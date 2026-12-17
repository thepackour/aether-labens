package com.aetherlabens.domain.world.application;

import com.aetherlabens.domain.world.domain.Chunk;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.domain.world.domain.WorldGenerator;
import com.aetherlabens.domain.world.infrastructure.ChunkJdbcRepository;
import com.aetherlabens.global.config.GameProperties;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class WorldConfig {

    private static final Logger log = LoggerFactory.getLogger(WorldConfig.class);

    /**
     * DB 에 저장된 청크로 맵을 만든다. 처음 켜졌거나 맵이 넓어져 빈 청크가 있으면
     * 그 청크만 시드로 생성하고, 생성한 청크는 다음 스냅샷 때 DB 에 저장된다.
     */
    @Bean
    public World world(GameProperties properties, ChunkJdbcRepository chunks) {
        World generated = new WorldGenerator(properties.worldSeed())
                .generate(properties.widthChunks(), properties.heightChunks());
        List<Chunk> saved = chunks.findAll();
        int loaded = 0;
        for (Chunk chunk : saved) {
            if (generated.hasChunk(chunk.cx(), chunk.cy())) {
                generated.putChunk(chunk);
                loaded++;
            }
        }
        log.info("맵 {}x{} 청크: DB 에서 {}개, 새로 생성 {}개", properties.widthChunks(), properties.heightChunks(),
                loaded, properties.widthChunks() * properties.heightChunks() - loaded);
        return generated;
    }
}
