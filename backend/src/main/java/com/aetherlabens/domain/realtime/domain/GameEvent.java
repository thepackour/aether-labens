package com.aetherlabens.domain.realtime.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.util.List;

/**
 * 맵 변화 하나. points 는 이 이벤트가 관련된 칸들이고, 그 칸 주변 청크를 보고 있는 플레이어에게만 보낸다.
 * points 가 비어 있으면 모두에게 보낸다.
 */
public record GameEvent(long id, EventType type, Object data, List<Point> points) {

    public boolean isGlobal() {
        return points.isEmpty();
    }
}
