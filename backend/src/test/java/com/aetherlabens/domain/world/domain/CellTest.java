package com.aetherlabens.domain.world.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class CellTest {

    @Test
    void 상위_4비트는_종류_하위_4비트는_내부_값() {
        byte cell = Cell.of(CellType.CRACKED, 5);

        assertThat(cell & 0xFF).isEqualTo(0x25);
        assertThat(Cell.type(cell)).isEqualTo(CellType.CRACKED);
        assertThat(Cell.value(cell)).isEqualTo(5);
    }

    @Test
    void 내부_값이_15를_넘으면_예외() {
        assertThatThrownBy(() -> Cell.of(CellType.WALL, 16)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void 상위_비트가_큰_값도_부호_없이_읽는다() {
        byte cell = (byte) 0xF3;
        assertThat(Cell.value(cell)).isEqualTo(3);
        assertThat(Cell.type(cell)).isEqualTo(CellType.EMPTY); // 아직 배정 안 된 종류는 빈칸으로 본다
    }
}
