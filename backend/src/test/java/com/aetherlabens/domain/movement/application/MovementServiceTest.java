package com.aetherlabens.domain.movement.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.aetherlabens.domain.crystal.domain.CrystalField;
import com.aetherlabens.domain.movement.domain.Direction;
import com.aetherlabens.domain.movement.dto.MoveResponse;
import com.aetherlabens.domain.player.application.PlayerService;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.player.dto.MyPlayerResponse;
import com.aetherlabens.domain.world.application.WorldCommandQueue;
import com.aetherlabens.domain.world.domain.Cell;
import com.aetherlabens.domain.world.domain.CellType;
import com.aetherlabens.domain.world.domain.Point;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.global.error.GameException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;

@SpringBootTest(properties = "game.daily-color-moves=2")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class MovementServiceTest {

    @Autowired
    World world;
    @Autowired
    CrystalField crystals;
    @Autowired
    PlayerService playerService;
    @Autowired
    MovementService movementService;
    @Autowired
    WorldCommandQueue queue;

    Player player;

    @BeforeEach
    void setUp() {
        // 시험용으로 가운데 5x5 공간을 깨끗이 비우고 테두리를 벽으로 둘러싼다: 빈칸은 (40..44, 40..44)
        queue.run(() -> {
            crystals.clear();
            for (int y = 39; y <= 45; y++) {
                for (int x = 39; x <= 45; x++) {
                    boolean edge = x == 39 || x == 45 || y == 39 || y == 45;
                    world.set(x, y, edge ? Cell.of(CellType.WALL, 0) : Cell.EMPTY);
                }
            }
        });
        MyPlayerResponse created = playerService.create("tester");
        player = playerService.authenticate(created.token());
        queue.run(() -> player.moveTo(new Point(40, 40)));
        playerService.connect(player);
    }

    @Test
    void 벽까지_미끄러지며_재화를_줍는다() {
        queue.run(() -> crystals.add(new Point(42, 40)));

        MoveResponse response = movementService.movePlayer(player, Direction.RIGHT);

        assertThat(response.to()).isEqualTo(new Point(44, 40));
        assertThat(response.collected()).containsExactly(new Point(42, 40));
        assertThat(player.crystals()).isEqualTo(1);
        assertThat(response.me().score()).isEqualTo(1);
    }

    @Test
    void 금_간_블록은_부딪힐_때마다_내구도가_줄고_0이면_부서진다() {
        queue.run(() -> world.set(43, 40, Cell.of(CellType.CRACKED, 2)));

        MoveResponse first = movementService.movePlayer(player, Direction.RIGHT);
        assertThat(first.to()).isEqualTo(new Point(42, 40));
        assertThat(Cell.value(world.get(43, 40))).isEqualTo(1);

        movementService.movePlayer(player, Direction.RIGHT);
        assertThat(world.typeAt(43, 40)).isEqualTo(CellType.EMPTY);

        assertThat(movementService.movePlayer(player, Direction.RIGHT).to()).isEqualTo(new Point(44, 40));
    }

    @Test
    void 색상_블록을_밀면_일일_횟수가_줄고_다_쓰면_막힌다() {
        Point block = new Point(42, 42);
        queue.run(() -> world.set(block, Cell.of(CellType.COLOR, 3)));

        MoveResponse moved = movementService.moveBlock(player, block, Direction.DOWN);

        assertThat(moved.to()).isEqualTo(new Point(42, 44));
        assertThat(world.typeAt(42, 42)).isEqualTo(CellType.EMPTY);
        assertThat(world.typeAt(42, 44)).isEqualTo(CellType.COLOR);
        assertThat(moved.me().colorMovesLeft()).isEqualTo(1);

        movementService.moveBlock(player, new Point(42, 44), Direction.UP);
        assertThatThrownBy(() -> movementService.moveBlock(player, new Point(42, 40), Direction.DOWN))
                .isInstanceOf(GameException.class);
    }

    @Test
    void 카메라_밖의_색상_블록은_못_민다() {
        Point far = new Point(80, 80);
        queue.run(() -> world.set(far, Cell.of(CellType.COLOR, 0)));

        assertThatThrownBy(() -> movementService.moveBlock(player, far, Direction.LEFT))
                .isInstanceOf(GameException.class)
                .hasMessageContaining("카메라");
    }

    @Test
    void 접속하지_않은_플레이어는_못_움직인다() {
        playerService.disconnect(player);
        queue.run(() -> { });

        assertThatThrownBy(() -> movementService.movePlayer(player, Direction.RIGHT))
                .isInstanceOf(GameException.class);
    }
}
