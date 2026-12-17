package com.aetherlabens.domain.player.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Repository;

@Repository
public class InMemoryPlayerRepository implements PlayerRepository {

    private final Map<String, Player> byId = new ConcurrentHashMap<>();
    private final Map<String, Player> byToken = new ConcurrentHashMap<>();
    private final Map<Point, Player> occupancy = new ConcurrentHashMap<>();

    @Override
    public Player save(Player player) {
        byId.put(player.id(), player);
        byToken.put(player.tokenHash(), player);
        return player;
    }

    @Override
    public Optional<Player> findById(String id) {
        return Optional.ofNullable(byId.get(id));
    }

    @Override
    public Optional<Player> findByTokenHash(String tokenHash) {
        return Optional.ofNullable(byToken.get(tokenHash));
    }

    @Override
    public Collection<Player> findAll() {
        return byId.values();
    }

    @Override
    public Collection<Player> findOnline() {
        return occupancy.values();
    }

    @Override
    public Optional<Player> findOnlineAt(Point point) {
        return Optional.ofNullable(occupancy.get(point));
    }

    @Override
    public void reindex(Player player, Point previousPosition) {
        if (previousPosition != null) {
            occupancy.remove(previousPosition, player);
        }
        if (player.isOnline()) {
            occupancy.put(player.position(), player);
        } else {
            occupancy.remove(player.position(), player);
        }
    }
}
