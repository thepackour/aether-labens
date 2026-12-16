package com.aetherlabens.domain.movement.dto;

/** cell 은 칸 1바이트를 0~255 정수로 담는다. */
public record CellChange(int x, int y, int cell) {
}
