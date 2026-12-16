package com.aetherlabens.domain.world.application;

import com.aetherlabens.domain.crystal.domain.CrystalField;
import com.aetherlabens.domain.player.domain.PlayerRepository;
import com.aetherlabens.domain.realtime.application.EventBroadcaster;
import com.aetherlabens.domain.world.domain.Chunk;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.domain.world.dto.ChunkResponse;
import com.aetherlabens.domain.world.dto.WorldInfoResponse;
import com.aetherlabens.domain.player.dto.PlayerResponse;
import com.aetherlabens.global.config.GameProperties;
import com.aetherlabens.global.error.ErrorCode;
import com.aetherlabens.global.error.GameException;
import java.util.Base64;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class WorldService {

    private final World world;
    private final CrystalField crystals;
    private final PlayerRepository players;
    private final EventBroadcaster broadcaster;
    private final WorldCommandQueue queue;
    private final GameProperties properties;

    public WorldService(World world, CrystalField crystals, PlayerRepository players,
                        EventBroadcaster broadcaster, WorldCommandQueue queue, GameProperties properties) {
        this.world = world;
        this.crystals = crystals;
        this.players = players;
        this.broadcaster = broadcaster;
        this.queue = queue;
        this.properties = properties;
    }

    public WorldInfoResponse info() {
        return new WorldInfoResponse(Chunk.SIZE, world.widthChunks(), world.heightChunks(),
                properties.viewRadius(), properties.dailyColorMoves());
    }

    /**
     * 청크 스냅샷. 큐 안에서 찍어서, 함께 돌려주는 lastEventId 이후의 이벤트만 적용하면 된다.
     */
    public ChunkResponse chunk(int cx, int cy) {
        if (!world.hasChunk(cx, cy)) {
            throw new GameException(ErrorCode.CHUNK_NOT_FOUND);
        }
        return queue.execute(() -> {
            Chunk chunk = world.chunk(cx, cy);
            List<PlayerResponse> playersInChunk = players.findOnline().stream()
                    .filter(p -> p.position().chunkX() == cx && p.position().chunkY() == cy)
                    .map(PlayerResponse::from)
                    .toList();
            return new ChunkResponse(
                    cx, cy,
                    Base64.getEncoder().encodeToString(chunk.copyCells()),
                    crystals.inChunk(cx, cy),
                    playersInChunk,
                    broadcaster.lastEventId());
        });
    }
}
