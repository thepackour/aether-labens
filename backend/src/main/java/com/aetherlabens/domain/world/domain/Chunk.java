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
    /** DB 에 아직 쓰지 않은 변경이 있는지. 새로 만든 청크는 처음부터 켜져 있다. */
    private volatile boolean dirty;

    public Chunk(int cx, int cy) {
        this(cx, cy, new byte[CELL_COUNT]);
        this.dirty = true;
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
        int index = localY * SIZE + localX;
        if (cells[index] != cell) {
            cells[index] = cell;
            dirty = true;
        }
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

    public byte[] copyCells() {
        return Arrays.copyOf(cells, cells.length);
    }
}
