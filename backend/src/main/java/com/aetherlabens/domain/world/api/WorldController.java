package com.aetherlabens.domain.world.api;

import com.aetherlabens.domain.world.application.WorldService;
import com.aetherlabens.domain.world.dto.ChunkResponse;
import com.aetherlabens.domain.world.dto.WorldInfoResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/world")
public class WorldController {

    private final WorldService worldService;

    public WorldController(WorldService worldService) {
        this.worldService = worldService;
    }

    @GetMapping
    public WorldInfoResponse info() {
        return worldService.info();
    }

    @GetMapping("/chunks/{cx}/{cy}")
    public ChunkResponse chunk(@PathVariable int cx, @PathVariable int cy) {
        return worldService.chunk(cx, cy);
    }
}
