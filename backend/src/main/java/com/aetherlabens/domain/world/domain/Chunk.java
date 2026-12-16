package com.aetherlabens.domain.world.domain;

import java.util.Arrays;

/**
 * 32x32 칸 묶음. 칸 하나는 1바이트, 인덱스는 y * 32 + x.
 */
public final class Chunk {

    public static final int SIZE = 32;
    public static final int CELL_COUNT = SIZE * SIZE;

    private final int cx;
    private final int cy;
    private final byte[] cells;

    public Chunk(int cx, int cy) {
        this(cx, cy, new byte[CELL_COUNT]);
    }

    public Chunk(int cx, int cy, byte[] cells) {
        if (cells.length != CELL_COUNT) {
            throw new IllegalArgumentException("청크는 " + CELL_COUNT + "바이트여야 합니다.");
        }
        this.cx = cx;
        this.cy = cy;
        this.cells = cells;
    }

    public int cx() {
        return cx;
    }

    public int cy() {
        return cy;
    }

    public byte get(int localX, int localY) {
        return cells[localY * SIZE + localX];
    }

    public void set(int localX, int localY, byte cell) {
        cells[localY * SIZE + localX] = cell;
    }

    public byte[] copyCells() {
        return Arrays.copyOf(cells, cells.length);
    }
}
