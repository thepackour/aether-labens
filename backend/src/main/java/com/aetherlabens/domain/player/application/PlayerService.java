package com.aetherlabens.domain.player.application;

import com.aetherlabens.domain.crystal.domain.CrystalField;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.player.domain.PlayerRepository;
import com.aetherlabens.domain.player.dto.MyPlayerResponse;
import com.aetherlabens.domain.player.dto.PlayerResponse;
import com.aetherlabens.domain.realtime.application.EventBroadcaster;
import com.aetherlabens.domain.realtime.domain.EventType;
import com.aetherlabens.domain.world.application.WorldCommandQueue;
import com.aetherlabens.domain.world.domain.CellType;
import com.aetherlabens.domain.world.domain.Point;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.global.config.GameProperties;
import com.aetherlabens.global.error.ErrorCode;
import com.aetherlabens.global.error.GameException;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Service;

@Service
public class PlayerService {

    private static final int PLAYER_COLORS = 8;
    private static final SecureRandom TOKEN_RANDOM = new SecureRandom();

    private final PlayerRepository players;
    private final World world;
    private final CrystalField crystals;
    private final WorldCommandQueue queue;
    private final EventBroadcaster broadcaster;
    private final GameProperties properties;

    public PlayerService(PlayerRepository players, World world, CrystalField crystals,
                         WorldCommandQueue queue, EventBroadcaster broadcaster, GameProperties properties) {
        this.players = players;
        this.world = world;
        this.crystals = crystals;
        this.queue = queue;
        this.broadcaster = broadcaster;
        this.properties = properties;
    }

    public MyPlayerResponse create(String name) {
        String token = newToken();
        return queue.execute(() -> {
            Player player = new Player(
                    UUID.randomUUID().toString(),
                    TokenHasher.hash(token),
                    name.strip(),
                    ThreadLocalRandom.current().nextInt(PLAYER_COLORS),
                    randomSpawn());
            players.save(player);
            return toMyResponse(player, token);
        });
    }

    public Player authenticate(String token) {
        return players.findByTokenHash(TokenHasher.hash(token)).orElseThrow(() -> new GameException(ErrorCode.UNAUTHORIZED));
    }

    public MyPlayerResponse me(Player player) {
        return toMyResponse(player, null);
    }

    /** 스트림 연결 시 호출. 처음 접속이면 서 있던 칸이 막혔을 수 있어 비어 있는 칸으로 옮긴다. */
    public void connect(Player player) {
        queue.run(() -> {
            if (!player.connect()) {
                return;
            }
            Point previous = player.position();
            if (!isFree(previous)) {
                player.moveTo(randomSpawn());
            }
            players.reindex(player, previous);
            broadcaster.publish(EventType.PLAYER_JOINED, PlayerResponse.from(player), player.position());
        });
    }

    public void disconnect(Player player) {
        queue.submit(() -> {
            if (!player.disconnect()) {
                return;
            }
            players.reindex(player, null);
            broadcaster.publish(EventType.PLAYER_LEFT, Map.of("id", player.id()), player.position());
        });
    }

    public LocalDate today() {
        return LocalDate.now(properties.zoneId());
    }

    /** @param token 생성할 때만 원문 토큰을 넘기고, 그 밖에는 null */
    public MyPlayerResponse toMyResponse(Player player, String token) {
        Point p = player.position();
        return new MyPlayerResponse(player.id(), player.name(), player.colorIndex(), p.x(), p.y(), player.score(),
                player.crystals(), player.colorMovesLeft(today(), properties.dailyColorMoves()),
                token);
    }

    private boolean isFree(Point p) {
        return world.inBounds(p.x(), p.y())
                && world.typeAt(p.x(), p.y()) == CellType.EMPTY
                && players.findOnlineAt(p).isEmpty()
                && !crystals.has(p);
    }

    private Point randomSpawn() {
        ThreadLocalRandom random = ThreadLocalRandom.current();
        while (true) {
            Point p = new Point(1 + random.nextInt(world.width() - 2), 1 + random.nextInt(world.height() - 2));
            if (isFree(p)) {
                return p;
            }
        }
    }

    private static String newToken() {
        byte[] bytes = new byte[24];
        TOKEN_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
