package com.aetherlabens.domain.world.dto;

public record WorldInfoResponse(
        int chunkSize,
        int widthChunks,
        int heightChunks,
        int viewRadius,
        int dailyColorMoves
) {
}
