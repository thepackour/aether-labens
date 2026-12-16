package com.aetherlabens.domain.movement.dto;

import com.aetherlabens.domain.movement.domain.Direction;
import jakarta.validation.constraints.NotNull;

public record BlockMoveRequest(int x, int y, @NotNull Direction direction) {
}
