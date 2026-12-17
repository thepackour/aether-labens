package com.aetherlabens.domain.crystal.application;

import com.aetherlabens.domain.crystal.domain.CrystalField;
import com.aetherlabens.domain.player.domain.PlayerRepository;
import com.aetherlabens.domain.realtime.application.EventBroadcaster;
import com.aetherlabens.domain.realtime.domain.EventType;
import com.aetherlabens.domain.world.application.WorldCommandQueue;
import com.aetherlabens.domain.world.domain.CellType;
import com.aetherlabens.domain.world.domain.Point;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.global.config.GameProperties;
import com.aetherlabens.domain.crystal.infrastructure.CrystalJdbcRepository;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 재화는 매일 0시(game.timezone 기준)에 맵 곳곳에 새로 뿌려진다.
 */
@Service
public class CrystalService {

    private final CrystalField crystals;
    private final World world;
    private final PlayerRepository players;
    private final WorldCommandQueue queue;
    private final EventBroadcaster broadcaster;
    private final GameProperties properties;
    private final CrystalJdbcRepository crystalRepository;
    private final Random random = new Random();

    public CrystalService(CrystalField crystals, World world, PlayerRepository players,
                          WorldCommandQueue queue, EventBroadcaster broadcaster, GameProperties properties,
                          CrystalJdbcRepository crystalRepository) {
        this.crystalRepository = crystalRepository;
        this.crystals = crystals;
        this.world = world;
        this.players = players;
        this.queue = queue;
        this.broadcaster = broadcaster;
        this.properties = properties;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(1)
    public void spawnOnStartup() {
        List<Point> saved = crystalRepository.findAll();
        if (saved.isEmpty()) {
            respawn(false);
        } else {
            queue.run(() -> crystals.load(saved));
        }
    }

    @Scheduled(cron = "0 0 0 * * *", zone = "${game.timezone:Asia/Seoul}")
    public void dailyRespawn() {
        respawn(true);
    }

    public void respawn(boolean notify) {
        queue.run(() -> {
            crystals.clear();
            int target = properties.dailyCrystals();
            int attempts = 0;
            while (crystals.size() < target && attempts++ < target * 50) {
                Point p = new Point(1 + random.nextInt(world.width() - 2), 1 + random.nextInt(world.height() - 2));
                if (world.typeAt(p.x(), p.y()) == CellType.EMPTY && players.findOnlineAt(p).isEmpty()) {
                    crystals.add(p);
                }
            }
            if (notify) {
                broadcaster.publish(EventType.RESYNC, Map.of("reason", "daily-crystals"));
            }
        });
    }
}
