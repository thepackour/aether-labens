package com.aetherlabens.domain.world.domain;

/**
 * 칸 1바이트의 상위 4비트. 충돌 동작이 다른 종류만 나눈다.
 */
public enum CellType {
    EMPTY(0),
    WALL(1),
    CRACKED(2),
    COLOR(3);

    private static final CellType[] BY_CODE = new CellType[16];

    static {
        for (CellType type : values()) {
            BY_CODE[type.code] = type;
        }
    }

    private final int code;

    CellType(int code) {
        this.code = code;
    }

    public int code() {
        return code;
    }

    /** 이 칸에 부딪히면 멈추는지. */
    public boolean isSolid() {
        return this != EMPTY;
    }

    public static CellType fromCode(int code) {
        CellType type = (code >= 0 && code < 16) ? BY_CODE[code] : null;
        return type == null ? EMPTY : type;
    }
}
