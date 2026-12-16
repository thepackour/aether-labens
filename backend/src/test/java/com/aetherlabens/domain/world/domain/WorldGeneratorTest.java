package com.aetherlabens.domain.world.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class WorldGeneratorTest {

    @Test
    void 같은_시드면_같은_맵() {
        World a = new WorldGenerator(42).generate(2, 2);
        World b = new WorldGenerator(42).generate(2, 2);

        for (int cy = 0; cy < 2; cy++) {
            for (int cx = 0; cx < 2; cx++) {
                assertThat(a.chunk(cx, cy).copyCells()).isEqualTo(b.chunk(cx, cy).copyCells());
            }
        }
    }

    @Test
    void 테두리는_전부_벽() {
        World world = new WorldGenerator(7).generate(3, 3);

        for (int x = 0; x < world.width(); x++) {
            assertThat(world.typeAt(x, 0)).isEqualTo(CellType.WALL);
            assertThat(world.typeAt(x, world.height() - 1)).isEqualTo(CellType.WALL);
        }
        for (int y = 0; y < world.height(); y++) {
            assertThat(world.typeAt(0, y)).isEqualTo(CellType.WALL);
            assertThat(world.typeAt(world.width() - 1, y)).isEqualTo(CellType.WALL);
        }
    }
}
