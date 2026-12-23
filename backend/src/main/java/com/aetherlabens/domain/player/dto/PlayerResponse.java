package com.aetherlabens.domain.player.dto;

import com.aetherlabens.domain.player.domain.Player;

/** 다른 플레이어에게도 보이는 공개 정보. */
public record PlayerResponse(String id, String name, int colorIndex, int x, int y, int score) {

    public static PlayerResponse from(Player player) {
        return new PlayerResponse(player.id(), player.name(), player.colorIndex(),
                player.position().x(), player.position().y(), player.score());
    }
}
