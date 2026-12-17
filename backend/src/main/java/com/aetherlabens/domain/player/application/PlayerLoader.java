package com.aetherlabens.domain.player.application;

import com.aetherlabens.domain.player.domain.PlayerRepository;
import com.aetherlabens.domain.player.infrastructure.PlayerJdbcRepository;
import com.aetherlabens.domain.world.application.WorldCommandQueue;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** 서버가 켜질 때 DB 의 플레이어를 전부 메모리로 불러온다. 재화를 뿌리기 전에 돈다. */
@Component
public class PlayerLoader {

    private static final Logger log = LoggerFactory.getLogger(PlayerLoader.class);

    private final PlayerJdbcRepository jdbc;
    private final PlayerRepository players;
    private final WorldCommandQueue queue;

    public PlayerLoader(PlayerJdbcRepository jdbc, PlayerRepository players, WorldCommandQueue queue) {
        this.jdbc = jdbc;
        this.players = players;
        this.queue = queue;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(0)
    public void load() {
        var loaded = jdbc.findAll();
        queue.run(() -> loaded.forEach(players::save));
        log.info("플레이어 {}명을 불러왔습니다", loaded.size());
    }
}
