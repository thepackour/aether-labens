package com.aetherlabens.domain.player.dto;

/** 본인에게만 보이는 정보. token 은 생성할 때만 담아 준다. */
public record MyPlayerResponse(
        String id,
        String name,
        int colorIndex,
        int x,
        int y,
        int score,
        int crystals,
        int colorMovesLeft,
        String token
) {
}
