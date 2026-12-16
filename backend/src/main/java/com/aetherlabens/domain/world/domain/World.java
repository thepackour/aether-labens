package com.aetherlabens.domain.world.domain;

/**
 * 청크로 나뉜 하나의 공유 맵. 변경은 WorldCommandQueue 스레드에서만 한다.
 */
public final class World {

    private final int widthChunks;
    private final int heightChunks;
    private final Chunk[] chunks;

    public World(int widthChunks, int heightChunks) {
        this.widthChunks = widthChunks;
        this.heightChunks = heightChunks;
        this.chunks = new Chunk[widthChunks * heightChunks];
        for (int cy = 0; cy < heightChunks; cy++) {
            for (int cx = 0; cx < widthChunks; cx++) {
                chunks[cy * widthChunks + cx] = new Chunk(cx, cy);
            }
        }
    }

    public int widthChunks() {
        return widthChunks;
    }

    public int heightChunks() {
        return heightChunks;
    }

    public int width() {
        return widthChunks * Chunk.SIZE;
    }

    public int height() {
        return heightChunks * Chunk.SIZE;
    }

    public boolean inBounds(int x, int y) {
        return x >= 0 && y >= 0 && x < width() && y < height();
    }

    public boolean hasChunk(int cx, int cy) {
        return cx >= 0 && cy >= 0 && cx < widthChunks && cy < heightChunks;
    }

    public Chunk chunk(int cx, int cy) {
        return chunks[cy * widthChunks + cx];
    }

    public byte get(int x, int y) {
        if (!inBounds(x, y)) {
            return Cell.of(CellType.WALL, 0);
        }
        return chunk(x / Chunk.SIZE, y / Chunk.SIZE).get(x % Chunk.SIZE, y % Chunk.SIZE);
    }

    public byte get(Point p) {
        return get(p.x(), p.y());
    }

    public void set(int x, int y, byte cell) {
        chunk(x / Chunk.SIZE, y / Chunk.SIZE).set(x % Chunk.SIZE, y % Chunk.SIZE, cell);
    }

    public void set(Point p, byte cell) {
        set(p.x(), p.y(), cell);
    }

    public CellType typeAt(int x, int y) {
        return Cell.type(get(x, y));
    }
}
