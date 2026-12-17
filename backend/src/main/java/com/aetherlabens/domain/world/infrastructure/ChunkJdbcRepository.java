package com.aetherlabens.domain.world.infrastructure;

import com.aetherlabens.domain.world.domain.Chunk;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ChunkJdbcRepository {

    private final JdbcTemplate jdbc;

    public ChunkJdbcRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Chunk> findAll() {
        return jdbc.query("SELECT cx, cy, cells FROM world_chunk",
                (rs, i) -> new Chunk(rs.getInt("cx"), rs.getInt("cy"), rs.getBytes("cells")));
    }

    /** @param chunks 저장할 청크 사본 */
    public void saveAll(List<Chunk> chunks) {
        jdbc.batchUpdate("""
                        INSERT INTO world_chunk (cx, cy, cells, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP(3))
                        ON DUPLICATE KEY UPDATE cells = VALUES(cells), updated_at = VALUES(updated_at)
                        """,
                chunks, chunks.size(), (ps, c) -> {
                    ps.setInt(1, c.cx());
                    ps.setInt(2, c.cy());
                    ps.setBytes(3, c.copyCells());
                });
    }
}
