package com.aetherlabens.domain.movement.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.util.List;

/**
 * @param end    멈춘 칸
 * @param passed 지나간 칸(멈춘 칸 포함, 출발 칸 제외)
 * @param hit    부딪힌 칸. 벽·블록이면 그 칸, 플레이어에 막혔으면 null
 */
public record SlideResult(Point start, Point end, List<Point> passed, Point hit) {

    public boolean moved() {
        return !start.equals(end);
    }
}
