package com.aetherlabens.domain.world.application;

import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.domain.world.domain.WorldGenerator;
import com.aetherlabens.global.config.GameProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class WorldConfig {

    @Bean
    public World world(GameProperties properties) {
        return new WorldGenerator(properties.worldSeed())
                .generate(properties.widthChunks(), properties.heightChunks());
    }
}
