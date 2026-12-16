package com.aetherlabens.domain.crystal.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * 맵에 흩어진 재화(에테르 결정) 위치. 칸 데이터와 따로 둔다.
 * 변경은 WorldCommandQueue 스레드에서만 한다.
 */
@Component
public class CrystalField {

    private final Set<Point> points = ConcurrentHashMap.newKeySet();

    public boolean has(Point p) {
        return points.contains(p);
    }

    public void add(Point p) {
        points.add(p);
    }

    /** @return 실제로 있던 결정을 주웠는지 */
    public boolean take(Point p) {
        return points.remove(p);
    }

    public void clear() {
        points.clear();
    }

    public int size() {
        return points.size();
    }

    public List<Point> inChunk(int cx, int cy) {
        return points.stream()
                .filter(p -> p.chunkX() == cx && p.chunkY() == cy)
                .toList();
    }
}
