package com.aetherlabens.domain.player.infrastructure;

import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.world.domain.Point;
import java.sql.Date;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class PlayerJdbcRepository {

    private final JdbcTemplate jdbc;

    public PlayerJdbcRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Player> findAll() {
        return jdbc.query("""
                SELECT id, token_hash, name, color_index, x, y, crystals, color_moves_used, color_moves_date
                FROM player
                """, (rs, i) -> {
            Date date = rs.getDate("color_moves_date");
            return new Player(
                    rs.getString("id"),
                    rs.getString("token_hash"),
                    rs.getString("name"),
                    rs.getInt("color_index"),
                    new Point(rs.getInt("x"), rs.getInt("y")),
                    rs.getInt("crystals"),
                    rs.getInt("color_moves_used"),
                    date == null ? null : date.toLocalDate());
        });
    }

    public void saveAll(List<Snapshot> players) {
        jdbc.batchUpdate("""
                        INSERT INTO player (id, token_hash, name, color_index, x, y, crystals,
                                            color_moves_used, color_moves_date, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
                        ON DUPLICATE KEY UPDATE x = VALUES(x), y = VALUES(y), crystals = VALUES(crystals),
                            color_moves_used = VALUES(color_moves_used), color_moves_date = VALUES(color_moves_date),
                            updated_at = VALUES(updated_at)
                        """,
                players, players.size(), (ps, p) -> {
                    ps.setString(1, p.id());
                    ps.setString(2, p.tokenHash());
                    ps.setString(3, p.name());
                    ps.setInt(4, p.colorIndex());
                    ps.setInt(5, p.x());
                    ps.setInt(6, p.y());
                    ps.setInt(7, p.crystals());
                    ps.setInt(8, p.colorMovesUsed());
                    ps.setDate(9, p.colorMovesDate() == null ? null : Date.valueOf(p.colorMovesDate()));
                });
    }

    /** 큐 안에서 찍은 플레이어 값. 저장은 큐 밖에서 한다. */
    public record Snapshot(String id, String tokenHash, String name, int colorIndex, int x, int y,
                           int crystals, int colorMovesUsed, LocalDate colorMovesDate) {

        public static Snapshot of(Player p) {
            return new Snapshot(p.id(), p.tokenHash(), p.name(), p.colorIndex(), p.position().x(), p.position().y(),
                    p.crystals(), p.colorMovesUsed(), p.colorMovesDate());
        }
    }
}
