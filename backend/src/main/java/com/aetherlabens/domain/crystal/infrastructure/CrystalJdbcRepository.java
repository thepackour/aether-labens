package com.aetherlabens.domain.crystal.infrastructure;

import com.aetherlabens.domain.world.domain.Point;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class CrystalJdbcRepository {

    private final JdbcTemplate jdbc;

    public CrystalJdbcRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Point> findAll() {
        return jdbc.query("SELECT x, y FROM crystal", (rs, i) -> new Point(rs.getInt("x"), rs.getInt("y")));
    }

    /** 재화 목록을 통째로 바꾼다. 호출하는 쪽에서 트랜잭션으로 묶는다. */
    public void replaceAll(List<Point> points) {
        jdbc.update("DELETE FROM crystal");
        jdbc.batchUpdate("INSERT INTO crystal (x, y) VALUES (?, ?)", points, points.size(), (ps, p) -> {
            ps.setInt(1, p.x());
            ps.setInt(2, p.y());
        });
    }
}
