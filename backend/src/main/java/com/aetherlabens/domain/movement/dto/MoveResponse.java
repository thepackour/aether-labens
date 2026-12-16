package com.aetherlabens.domain.movement.dto;

import com.aetherlabens.domain.player.dto.MyPlayerResponse;
import com.aetherlabens.domain.world.domain.Point;
import java.util.List;

/**
 * 서버가 계산한 이동 결과. 클라이언트는 이걸 그대로 그린다.
 *
 * @param eventId 이 이동으로 생긴 player-moved / block-moved 이벤트 ID (SSE 로 다시 받으면 무시해도 된다)
 */
public record MoveResponse(
        Point from,
        Point to,
        List<Point> collected,
        List<CellChange> changedCells,
        MyPlayerResponse me,
        long eventId
) {
}
