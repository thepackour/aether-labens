package com.aetherlabens.domain.movement.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.aetherlabens.domain.world.domain.Point;
import java.util.Set;
import org.junit.jupiter.api.Test;

class SliderTest {

    /** 10x10, 테두리 벽. */
    private static Board board(Set<Point> walls, Set<Point> players, Set<Point> crystals) {
        return new Board() {
            @Override
            public boolean isSolid(Point p) {
                return p.x() <= 0 || p.y() <= 0 || p.x() >= 9 || p.y() >= 9 || walls.contains(p);
            }

            @Override
            public boolean isOccupied(Point p) {
                return players.contains(p);
            }

            @Override
            public boolean hasCrystal(Point p) {
                return crystals.contains(p);
            }
        };
    }

    @Test
    void 벽에_부딪힐_때까지_미끄러진다() {
        SlideResult result = Slider.slide(board(Set.of(), Set.of(), Set.of()), new Point(2, 2), Direction.RIGHT, false);

        assertThat(result.end()).isEqualTo(new Point(8, 2));
        assertThat(result.hit()).isEqualTo(new Point(9, 2));
        assertThat(result.passed()).hasSize(6);
    }

    @Test
    void 블록_바로_앞_칸에서_멈춘다() {
        SlideResult result = Slider.slide(board(Set.of(new Point(2, 6)), Set.of(), Set.of()),
                new Point(2, 2), Direction.DOWN, false);

        assertThat(result.end()).isEqualTo(new Point(2, 5));
        assertThat(result.hit()).isEqualTo(new Point(2, 6));
    }

    @Test
    void 다른_플레이어_앞에서_멈추고_hit_은_없다() {
        SlideResult result = Slider.slide(board(Set.of(), Set.of(new Point(5, 2)), Set.of()),
                new Point(2, 2), Direction.RIGHT, false);

        assertThat(result.end()).isEqualTo(new Point(4, 2));
        assertThat(result.hit()).isNull();
    }

    @Test
    void 바로_막혀_있으면_제자리() {
        SlideResult result = Slider.slide(board(Set.of(), Set.of(), Set.of()), new Point(1, 1), Direction.UP, false);

        assertThat(result.moved()).isFalse();
        assertThat(result.passed()).isEmpty();
    }

    @Test
    void 플레이어는_재화를_지나가고_블록은_재화_앞에서_멈춘다() {
        Board board = board(Set.of(), Set.of(), Set.of(new Point(4, 2)));

        assertThat(Slider.slide(board, new Point(2, 2), Direction.RIGHT, false).end()).isEqualTo(new Point(8, 2));
        assertThat(Slider.slide(board, new Point(2, 2), Direction.RIGHT, true).end()).isEqualTo(new Point(3, 2));
    }
}
