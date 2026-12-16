package com.aetherlabens.domain.movement.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.util.ArrayList;
import java.util.List;

/**
 * 리코셰 로봇식 이동: 고른 방향으로 무언가에 부딪힐 때까지 미끄러진다. 중간에 멈출 수 없다.
 */
public final class Slider {

    private Slider() {
    }

    /**
     * @param stopBeforeCrystal true 면 재화가 놓인 칸 앞에서도 멈춘다(색상 블록용).
     */
    public static SlideResult slide(Board board, Point start, Direction direction, boolean stopBeforeCrystal) {
        Point current = start;
        List<Point> passed = new ArrayList<>();
        while (true) {
            Point next = current.offset(direction.dx(), direction.dy());
            if (board.isSolid(next)) {
                return new SlideResult(start, current, passed, next);
            }
            if (board.isOccupied(next) || (stopBeforeCrystal && board.hasCrystal(next))) {
                return new SlideResult(start, current, passed, null);
            }
            current = next;
            passed.add(current);
        }
    }
}
