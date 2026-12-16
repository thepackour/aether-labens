package com.aetherlabens.global.config;

import java.time.ZoneId;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 게임 설정값. application.yml 의 game.* 또는 환경 변수(GAME_WORLD_SEED 등)로 바꿀 수 있다.
 */
@ConfigurationProperties(prefix = "game")
public record GameProperties(
        long worldSeed,
        int widthChunks,
        int heightChunks,
        int viewRadius,
        int dailyColorMoves,
        int dailyCrystals,
        String timezone,
        List<String> allowedOrigins
) {

    public GameProperties {
        if (widthChunks <= 0) widthChunks = 3;
        if (heightChunks <= 0) heightChunks = 3;
        if (viewRadius <= 0) viewRadius = 10;
        if (dailyColorMoves <= 0) dailyColorMoves = 10;
        if (dailyCrystals <= 0) dailyCrystals = 150;
        if (timezone == null || timezone.isBlank()) timezone = "Asia/Seoul";
        allowedOrigins = allowedOrigins == null ? List.of()
                : allowedOrigins.stream().map(String::strip).filter(o -> !o.isEmpty()).toList();
    }

    public ZoneId zoneId() {
        return ZoneId.of(timezone);
    }
}
