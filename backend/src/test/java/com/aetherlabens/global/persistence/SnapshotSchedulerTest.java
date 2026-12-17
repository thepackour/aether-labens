package com.aetherlabens.global.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.aetherlabens.domain.crystal.domain.CrystalField;
import com.aetherlabens.domain.crystal.infrastructure.CrystalJdbcRepository;
import com.aetherlabens.domain.movement.application.MovementService;
import com.aetherlabens.domain.movement.domain.Direction;
import com.aetherlabens.domain.player.application.PlayerService;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.player.infrastructure.PlayerJdbcRepository;
import com.aetherlabens.domain.world.application.WorldCommandQueue;
import com.aetherlabens.domain.world.application.WorldConfig;
import com.aetherlabens.domain.world.domain.Cell;
import com.aetherlabens.domain.world.domain.CellType;
import com.aetherlabens.domain.world.domain.Chunk;
import com.aetherlabens.domain.world.domain.Point;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.domain.world.infrastructure.ChunkJdbcRepository;
import com.aetherlabens.global.config.GameProperties;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;

@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class SnapshotSchedulerTest {

    @Autowired
    SnapshotScheduler scheduler;
    @Autowired
    World world;
    @Autowired
    WorldCommandQueue queue;
    @Autowired
    CrystalField crystals;
    @Autowired
    PlayerService playerService;
    @Autowired
    MovementService movementService;
    @Autowired
    ChunkJdbcRepository chunkJdbc;
    @Autowired
    PlayerJdbcRepository playerJdbc;
    @Autowired
    CrystalJdbcRepository crystalJdbc;
    @Autowired
    GameProperties properties;

    @Test
    void 처음_저장하면_생성한_맵_전체와_재화가_DB에_들어간다() {
        scheduler.flush();

        assertThat(chunkJdbc.findAll()).hasSize(world.widthChunks() * world.heightChunks());
        assertThat(crystalJdbc.findAll()).hasSize(crystals.size());
        // 바뀐 게 없으면 아무것도 쓰지 않는다
        assertThat(scheduler.flush()).isZero();
    }

    @Test
    void 바뀐_칸과_플레이어만_다시_저장된다() {
        scheduler.flush();
        Point cell = new Point(40, 40);
        queue.run(() -> world.set(cell, Cell.of(CellType.COLOR, 2)));
        var created = playerService.create("저장");
        Player player = playerService.authenticate(created.token());

        assertThat(scheduler.flush()).isEqualTo(2); // 청크 1개 + 플레이어 1명

        Chunk saved = chunkJdbc.findAll().stream()
                .filter(c -> c.cx() == cell.chunkX() && c.cy() == cell.chunkY())
                .findFirst().orElseThrow();
        assertThat(Cell.type(saved.get(cell.x() % Chunk.SIZE, cell.y() % Chunk.SIZE))).isEqualTo(CellType.COLOR);

        Player loaded = playerJdbc.findAll().getFirst();
        assertThat(loaded.id()).isEqualTo(player.id());
        assertThat(loaded.name()).isEqualTo("저장");
        assertThat(loaded.tokenHash()).isNotEqualTo(created.token()).hasSize(64);
    }

    @Test
    void 이동한_위치와_재화를_저장한다() {
        var created = playerService.create("이동");
        Player player = playerService.authenticate(created.token());
        queue.run(() -> {
            crystals.clear();
            for (int x = 39; x <= 45; x++) {
                world.set(x, 39, Cell.of(CellType.WALL, 0));
                world.set(x, 41, Cell.of(CellType.WALL, 0));
                world.set(x, 40, x == 39 || x == 45 ? Cell.of(CellType.WALL, 0) : Cell.EMPTY);
            }
            crystals.add(new Point(42, 40));
            player.moveTo(new Point(40, 40));
        });
        playerService.connect(player);
        movementService.movePlayer(player, Direction.RIGHT);

        scheduler.flush();

        Player loaded = playerJdbc.findAll().getFirst();
        assertThat(loaded.position()).isEqualTo(new Point(44, 40));
        assertThat(loaded.crystals()).isEqualTo(1);
        assertThat(crystalJdbc.findAll()).doesNotContain(new Point(42, 40));
    }

    @Test
    void 서버가_다시_켜지면_DB의_청크를_쓰고_없는_청크만_생성한다() {
        Point cell = new Point(5, 5);
        queue.run(() -> world.set(cell, Cell.of(CellType.CRACKED, 7)));
        scheduler.flush();

        World reloaded = new WorldConfig().world(properties, chunkJdbc);

        assertThat(Cell.value(reloaded.get(cell))).isEqualTo(7);
        assertThat(reloaded.chunks()).noneMatch(Chunk::takeDirty);
    }
}
