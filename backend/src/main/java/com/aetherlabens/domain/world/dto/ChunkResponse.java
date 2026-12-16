package com.aetherlabens.domain.world.dto;

import com.aetherlabens.domain.player.dto.PlayerResponse;
import com.aetherlabens.domain.world.domain.Point;
import java.util.List;

/**
 * cells 는 1024바이트 칸 데이터를 Base64 로 담는다.
 */
public record ChunkResponse(
        int cx,
        int cy,
        String cells,
        List<Point> crystals,
        List<PlayerResponse> players,
        long lastEventId
) {
}
