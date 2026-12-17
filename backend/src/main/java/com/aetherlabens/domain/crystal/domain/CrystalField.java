package com.aetherlabens.domain.crystal.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.util.Collection;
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
    private volatile boolean dirty;

    public boolean has(Point p) {
        return points.contains(p);
    }

    public void add(Point p) {
        if (points.add(p)) {
            dirty = true;
        }
    }

    /** @return 실제로 있던 결정을 주웠는지 */
    public boolean take(Point p) {
        boolean removed = points.remove(p);
        if (removed) {
            dirty = true;
        }
        return removed;
    }

    public void clear() {
        if (!points.isEmpty()) {
            points.clear();
            dirty = true;
        }
    }

    /** DB 에서 불러올 때. 저장할 변경으로 치지 않는다. */
    public void load(Collection<Point> loaded) {
        points.clear();
        points.addAll(loaded);
        dirty = false;
    }

    public List<Point> snapshot() {
        return List.copyOf(points);
    }

    /** 저장할 변경이 있었는지 확인하고 표시를 지운다. */
    public boolean takeDirty() {
        boolean was = dirty;
        dirty = false;
        return was;
    }

    public void markDirty() {
        dirty = true;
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
