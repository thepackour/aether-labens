package com.aetherlabens.domain.world.domain;

/**
 * 칸 1바이트 인코딩: 상위 4비트 = 종류, 하위 4비트 = 내부 값.
 * <ul>
 *   <li>벽: 겉모양 번호</li>
 *   <li>금 간 블록: 남은 내구도(1~15)</li>
 *   <li>색상 블록: 색 번호</li>
 * </ul>
 */
public final class Cell {

    public static final byte EMPTY = 0;

    private Cell() {
    }

    public static byte of(CellType type, int value) {
        if (value < 0 || value > 15) {
            throw new IllegalArgumentException("내부 값은 0~15 이어야 합니다: " + value);
        }
        return (byte) ((type.code() << 4) | value);
    }

    public static CellType type(byte cell) {
        return CellType.fromCode((cell & 0xF0) >>> 4);
    }

    public static int value(byte cell) {
        return cell & 0x0F;
    }
}
