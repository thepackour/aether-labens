package com.aetherlabens.domain.world.domain;

public record Point(int x, int y) {

    public Point offset(int dx, int dy) {
        return new Point(x + dx, y + dy);
    }

    public int chunkX() {
        return Math.floorDiv(x, Chunk.SIZE);
    }

    public int chunkY() {
        return Math.floorDiv(y, Chunk.SIZE);
    }
}
