package com.aetherlabens.domain.realtime.application;

import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.realtime.domain.EventType;
import com.aetherlabens.domain.realtime.domain.GameEvent;
import com.aetherlabens.domain.world.domain.Point;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * SSE 로 맵 변화를 밀어 준다.
 * <ul>
 *   <li>이벤트마다 1씩 늘어나는 ID를 붙인다.</li>
 *   <li>최근 이벤트를 버퍼에 두어, 다시 연결하면 놓친 이벤트부터 보낸다.</li>
 *   <li>버퍼보다 오래 끊겼으면 resync 를 보내 청크를 통째로 다시 받게 한다.</li>
 *   <li>플레이어가 있는 청크 주변 3x3 청크의 이벤트만 보낸다.</li>
 * </ul>
 * publish 는 WorldCommandQueue 스레드에서 불리고, 실제 전송은 별도 디스패처 스레드에서 순서대로 한다.
 */
@Component
public class EventBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(EventBroadcaster.class);
    private static final int BUFFER_SIZE = 2048;
    private static final long EMITTER_TIMEOUT_MS = 30 * 60 * 1000L;

    private final AtomicLong sequence = new AtomicLong();
    private final Deque<GameEvent> buffer = new ArrayDeque<>();
    private final Set<Subscriber> subscribers = ConcurrentHashMap.newKeySet();
    private final ExecutorService dispatcher = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "sse-dispatcher");
        thread.setDaemon(true);
        return thread;
    });

    public long lastEventId() {
        return sequence.get();
    }

    public GameEvent publish(EventType type, Object data, Point... points) {
        return publish(type, data, List.of(points));
    }

    public synchronized GameEvent publish(EventType type, Object data, List<Point> points) {
        GameEvent event = new GameEvent(sequence.incrementAndGet(), type, data, List.copyOf(points));
        buffer.addLast(event);
        while (buffer.size() > BUFFER_SIZE) {
            buffer.removeFirst();
        }
        dispatcher.execute(() -> {
            for (Subscriber subscriber : subscribers) {
                subscriber.deliver(event);
            }
        });
        return event;
    }

    /**
     * @param lastEventId 클라이언트가 마지막으로 받은 이벤트 ID. 처음 연결이면 null.
     * @param onClose     연결이 끝났을 때 한 번 불린다.
     */
    public SseEmitter subscribe(Player player, Long lastEventId, Consumer<Player> onClose) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        Subscriber subscriber = new Subscriber(player, emitter, onClose);
        emitter.onCompletion(subscriber::close);
        emitter.onTimeout(subscriber::close);
        emitter.onError(e -> subscriber.close());

        dispatcher.execute(() -> {
            long current = sequence.get();
            if (lastEventId == null) {
                subscriber.lastSentId = current;
                subscriber.sendRaw("hello", current, Map.of("lastEventId", current));
            } else {
                List<GameEvent> missed = missedSince(lastEventId);
                if (missed == null) {
                    subscriber.lastSentId = current;
                    subscriber.sendRaw(EventType.RESYNC.wireName(), current, Map.of("reason", "too-old"));
                } else {
                    subscriber.lastSentId = lastEventId;
                    missed.forEach(subscriber::deliver);
                }
            }
            if (!subscriber.closed) {
                subscribers.add(subscriber);
            }
        });
        return emitter;
    }

    /** 끊긴 연결을 빨리 찾고 프록시가 연결을 끊지 않게 주기적으로 주석을 보낸다. */
    @Scheduled(fixedRate = 15_000)
    public void heartbeat() {
        dispatcher.execute(() -> subscribers.forEach(Subscriber::ping));
    }

    public int subscriberCount() {
        return subscribers.size();
    }

    private synchronized List<GameEvent> missedSince(long lastEventId) {
        long current = sequence.get();
        if (lastEventId > current) {
            return null; // 서버가 다시 켜졌다
        }
        if (lastEventId == current) {
            return List.of();
        }
        GameEvent oldest = buffer.peekFirst();
        if (oldest == null || oldest.id() > lastEventId + 1) {
            return null;
        }
        List<GameEvent> missed = new ArrayList<>();
        for (GameEvent event : buffer) {
            if (event.id() > lastEventId) {
                missed.add(event);
            }
        }
        return missed;
    }

    @PreDestroy
    void shutdown() {
        dispatcher.shutdownNow();
        for (Subscriber s : subscribers) {
            try {
                s.emitter.complete();
            } catch (RuntimeException ignored) {
                // 컨테이너가 이미 응답을 정리했다
            }
        }
    }

    private final class Subscriber {
        private final Player player;
        private final SseEmitter emitter;
        private final Consumer<Player> onClose;
        private volatile boolean closed;
        private long lastSentId;

        private Subscriber(Player player, SseEmitter emitter, Consumer<Player> onClose) {
            this.player = player;
            this.emitter = emitter;
            this.onClose = onClose;
        }

        void deliver(GameEvent event) {
            if (closed || event.id() <= lastSentId) {
                return;
            }
            lastSentId = event.id();
            if (isRelevant(event)) {
                sendRaw(event.type().wireName(), event.id(), event.data());
            }
        }

        private boolean isRelevant(GameEvent event) {
            if (event.isGlobal()) {
                return true;
            }
            Point me = player.position();
            int pcx = me.chunkX();
            int pcy = me.chunkY();
            for (Point p : event.points()) {
                if (Math.abs(p.chunkX() - pcx) <= 1 && Math.abs(p.chunkY() - pcy) <= 1) {
                    return true;
                }
            }
            return false;
        }

        void sendRaw(String name, long id, Object data) {
            try {
                emitter.send(SseEmitter.event().id(Long.toString(id)).name(name).data(data, MediaType.APPLICATION_JSON));
            } catch (IOException | IllegalStateException e) {
                log.debug("SSE 전송 실패, 연결을 닫습니다: {}", e.getMessage());
                close();
            }
        }

        void ping() {
            try {
                emitter.send(SseEmitter.event().comment("ping"));
            } catch (IOException | IllegalStateException e) {
                close();
            }
        }

        void close() {
            if (closed) {
                return;
            }
            closed = true;
            subscribers.remove(this);
            try {
                emitter.complete();
            } catch (Exception ignored) {
                // 이미 닫혔다
            }
            try {
                onClose.accept(player);
            } catch (Exception e) {
                log.warn("연결 종료 처리 실패", e);
            }
        }
    }
}
