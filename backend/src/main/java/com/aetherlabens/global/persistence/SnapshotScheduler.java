package com.aetherlabens.global.persistence;

import com.aetherlabens.domain.crystal.domain.CrystalField;
import com.aetherlabens.domain.crystal.infrastructure.CrystalJdbcRepository;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.player.domain.PlayerRepository;
import com.aetherlabens.domain.player.infrastructure.PlayerJdbcRepository;
import com.aetherlabens.domain.world.application.WorldCommandQueue;
import com.aetherlabens.domain.world.domain.Chunk;
import com.aetherlabens.domain.world.domain.Point;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.domain.world.infrastructure.ChunkJdbcRepository;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 게임 상태는 메모리(단일 명령 큐)가 기준이고, 바뀐 부분만 주기적으로 DB 에 쓴다(write-behind).
 * 큐 안에서는 바뀐 값의 사본만 빠르게 찍고, 실제 DB 쓰기는 큐 밖에서 해서 이동 처리를 막지 않는다.
 * 서버가 내려갈 때도 한 번 더 저장한다.
 */
@Component
public class SnapshotScheduler {

    private static final Logger log = LoggerFactory.getLogger(SnapshotScheduler.class);

    private final World world;
    private final PlayerRepository players;
    private final CrystalField crystals;
    private final WorldCommandQueue queue;
    private final ChunkJdbcRepository chunkJdbc;
    private final PlayerJdbcRepository playerJdbc;
    private final CrystalJdbcRepository crystalJdbc;
    private final TransactionTemplate tx;

    public SnapshotScheduler(World world, PlayerRepository players, CrystalField crystals, WorldCommandQueue queue,
                             ChunkJdbcRepository chunkJdbc, PlayerJdbcRepository playerJdbc,
                             CrystalJdbcRepository crystalJdbc, TransactionTemplate tx) {
        this.world = world;
        this.players = players;
        this.crystals = crystals;
        this.queue = queue;
        this.chunkJdbc = chunkJdbc;
        this.playerJdbc = playerJdbc;
        this.crystalJdbc = crystalJdbc;
        this.tx = tx;
    }

    @Scheduled(fixedDelayString = "${game.snapshot-interval-ms:3000}", initialDelay = 1000)
    public void flushPeriodically() {
        flush();
    }

    @EventListener(ContextClosedEvent.class)
    public void flushOnShutdown() {
        flush();
    }

    /** @return 저장한 청크·플레이어 수 (테스트용) */
    public synchronized int flush() {
        Snapshot snapshot;
        try {
            snapshot = queue.execute(this::capture);
        } catch (RuntimeException e) {
            log.warn("스냅샷을 찍지 못했습니다: {}", e.getMessage());
            return 0;
        }
        if (snapshot.isEmpty()) {
            return 0;
        }
        try {
            tx.executeWithoutResult(status -> {
                if (!snapshot.chunks().isEmpty()) {
                    chunkJdbc.saveAll(snapshot.chunks());
                }
                if (!snapshot.players().isEmpty()) {
                    playerJdbc.saveAll(snapshot.players());
                }
                if (snapshot.crystals() != null) {
                    crystalJdbc.replaceAll(snapshot.crystals());
                }
            });
        } catch (RuntimeException e) {
            // 다음 주기에 다시 쓰도록 표시를 되돌린다
            log.error("DB 저장 실패, 다음 주기에 다시 시도합니다", e);
            queue.submit(() -> snapshot.restoreDirty(world, players, crystals));
            return 0;
        }
        return snapshot.chunks().size() + snapshot.players().size();
    }

    private Snapshot capture() {
        List<Chunk> chunks = new ArrayList<>();
        for (Chunk chunk : world.chunks()) {
            if (chunk.takeDirty()) {
                chunks.add(new Chunk(chunk.cx(), chunk.cy(), chunk.copyCells()));
            }
        }
        List<PlayerJdbcRepository.Snapshot> changedPlayers = new ArrayList<>();
        for (Player player : players.findAll()) {
            if (player.takeDirty()) {
                changedPlayers.add(PlayerJdbcRepository.Snapshot.of(player));
            }
        }
        List<Point> crystalPoints =
                crystals.takeDirty() ? crystals.snapshot() : null;
        return new Snapshot(chunks, changedPlayers, crystalPoints);
    }

    private record Snapshot(List<Chunk> chunks, List<PlayerJdbcRepository.Snapshot> players,
                            List<Point> crystals) {

        boolean isEmpty() {
            return chunks.isEmpty() && players.isEmpty() && crystals == null;
        }

        void restoreDirty(World world, PlayerRepository repo, CrystalField field) {
            chunks.forEach(c -> world.chunk(c.cx(), c.cy()).markDirty());
            players.forEach(p -> repo.findById(p.id()).ifPresent(Player::markDirty));
            if (crystals != null) {
                field.markDirty();
            }
        }
    }
}
