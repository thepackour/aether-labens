package com.aetherlabens.domain.world.domain;

import java.util.Random;

/**
 * 시드로 고정 맵을 만든다. 같은 시드면 항상 같은 맵이 나온다.
 * 초기 개발용 고정 맵이고, 맵 자동 생성·확장은 이후 과제다.
 */
public final class WorldGenerator {

    private static final int COLOR_COUNT = 6;

    private final long seed;

    public WorldGenerator(long seed) {
        this.seed = seed;
    }

    public World generate(int widthChunks, int heightChunks) {
        World world = new World(widthChunks, heightChunks);
        Random random = new Random(seed);
        int w = world.width();
        int h = world.height();

        // 바깥 테두리 벽
        for (int x = 0; x < w; x++) {
            world.set(x, 0, wall(random));
            world.set(x, h - 1, wall(random));
        }
        for (int y = 0; y < h; y++) {
            world.set(0, y, wall(random));
            world.set(w - 1, y, wall(random));
        }

        int area = w * h;

        // 1~4칸짜리 벽 조각 (리코셰 로봇 판처럼 드문드문)
        for (int i = 0; i < area / 28; i++) {
            int x = 1 + random.nextInt(w - 2);
            int y = 1 + random.nextInt(h - 2);
            int length = 1 + random.nextInt(4);
            boolean horizontal = random.nextBoolean();
            for (int k = 0; k < length; k++) {
                int px = horizontal ? x + k : x;
                int py = horizontal ? y : y + k;
                if (px > 0 && py > 0 && px < w - 1 && py < h - 1) {
                    world.set(px, py, wall(random));
                }
            }
        }

        // L자 벽
        for (int i = 0; i < area / 220; i++) {
            int x = 2 + random.nextInt(w - 5);
            int y = 2 + random.nextInt(h - 5);
            int dx = random.nextBoolean() ? 1 : -1;
            int dy = random.nextBoolean() ? 1 : -1;
            world.set(x, y, wall(random));
            world.set(x + dx, y, wall(random));
            world.set(x, y + dy, wall(random));
        }

        // 큰 덩어리 (2x2 ~ 3x3)
        for (int i = 0; i < area / 600; i++) {
            int size = 2 + random.nextInt(2);
            int x = 2 + random.nextInt(w - size - 3);
            int y = 2 + random.nextInt(h - size - 3);
            for (int dy = 0; dy < size; dy++) {
                for (int dx = 0; dx < size; dx++) {
                    world.set(x + dx, y + dy, wall(random));
                }
            }
        }

        // 금 간 블록
        for (int i = 0; i < area / 70; i++) {
            Point p = randomEmpty(world, random);
            world.set(p, Cell.of(CellType.CRACKED, 1 + random.nextInt(5)));
        }

        // 색상 블록
        for (int i = 0; i < area / 90; i++) {
            Point p = randomEmpty(world, random);
            world.set(p, Cell.of(CellType.COLOR, random.nextInt(COLOR_COUNT)));
        }
        return world;
    }

    private static byte wall(Random random) {
        return Cell.of(CellType.WALL, random.nextInt(4));
    }

    private static Point randomEmpty(World world, Random random) {
        while (true) {
            int x = 1 + random.nextInt(world.width() - 2);
            int y = 1 + random.nextInt(world.height() - 2);
            if (world.typeAt(x, y) == CellType.EMPTY) {
                return new Point(x, y);
            }
        }
    }
}
