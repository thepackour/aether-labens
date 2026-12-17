package com.aetherlabens.domain.player.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.util.Collection;
import java.util.Optional;

/**
 * 플레이어 저장소. DB가 정해지기 전까지는 메모리 구현을 쓴다.
 * 위치 색인(occupancy)은 접속 중인 플레이어만 담는다.
 */
public interface PlayerRepository {

    Player save(Player player);

    Optional<Player> findById(String id);

    Optional<Player> findByTokenHash(String tokenHash);

    Collection<Player> findAll();

    Collection<Player> findOnline();

    /** 해당 칸에 서 있는 접속 중 플레이어. */
    Optional<Player> findOnlineAt(Point point);

    /** 접속 상태나 위치가 바뀌었을 때 위치 색인을 맞춘다. */
    void reindex(Player player, Point previousPosition);
}
