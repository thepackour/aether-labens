package com.aetherlabens.domain.movement.domain;

import com.aetherlabens.domain.world.domain.Point;

/** 미끄러짐 계산에 필요한 맵 정보. */
public interface Board {

    /** 벽·블록·맵 밖처럼 들어갈 수 없는 칸인지. */
    boolean isSolid(Point p);

    /** 다른 플레이어가 서 있는지. */
    boolean isOccupied(Point p);

    /** 재화가 놓여 있는지. */
    boolean hasCrystal(Point p);
}
