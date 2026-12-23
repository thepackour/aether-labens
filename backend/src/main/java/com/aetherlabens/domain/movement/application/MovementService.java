package com.aetherlabens.domain.movement.application;

import com.aetherlabens.domain.crystal.domain.CrystalField;
import com.aetherlabens.domain.movement.domain.Board;
import com.aetherlabens.domain.movement.domain.Direction;
import com.aetherlabens.domain.movement.domain.SlideResult;
import com.aetherlabens.domain.movement.domain.Slider;
import com.aetherlabens.domain.movement.dto.CellChange;
import com.aetherlabens.domain.movement.dto.MoveResponse;
import com.aetherlabens.domain.player.application.PlayerService;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.player.domain.PlayerRepository;
import com.aetherlabens.domain.realtime.application.EventBroadcaster;
import com.aetherlabens.domain.realtime.domain.EventType;
import com.aetherlabens.domain.realtime.domain.GameEvent;
import com.aetherlabens.domain.world.application.WorldCommandQueue;
import com.aetherlabens.domain.world.domain.Cell;
import com.aetherlabens.domain.world.domain.CellType;
import com.aetherlabens.domain.world.domain.Point;
import com.aetherlabens.domain.world.domain.World;
import com.aetherlabens.global.config.GameProperties;
import com.aetherlabens.global.error.ErrorCode;
import com.aetherlabens.global.error.GameException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * 서버 권한형 이동. 클라이언트는 방향만 보내고, 결과는 전부 여기서 계산한다.
 * 모든 계산은 WorldCommandQueue 에서 하나씩 순서대로 처리된다.
 */
@Service
public class MovementService {

    private final World world;
    private final CrystalField crystals;
    private final PlayerRepository players;
    private final PlayerService playerService;
    private final WorldCommandQueue queue;
    private final EventBroadcaster broadcaster;
    private final GameProperties properties;

    public MovementService(World world, CrystalField crystals, PlayerRepository players, PlayerService playerService,
                           WorldCommandQueue queue, EventBroadcaster broadcaster, GameProperties properties) {
        this.world = world;
        this.crystals = crystals;
        this.players = players;
        this.playerService = playerService;
        this.queue = queue;
        this.broadcaster = broadcaster;
        this.properties = properties;
    }

    public MoveResponse movePlayer(Player player, Direction direction) {
        return queue.execute(() -> {
            requireOnline(player);
            SlideResult result = Slider.slide(board(), player.position(), direction, false);

            List<Point> collected = new ArrayList<>();
            for (Point p : result.passed()) {
                if (crystals.take(p)) {
                    collected.add(p);
                }
            }
            player.addCrystals(collected.size());

            Point from = result.start();
            player.moveTo(result.end());
            players.reindex(player, from);

            List<CellChange> changed = applyHit(result.hit());

            Map<String, Object> data = new LinkedHashMap<>();
            data.put("id", player.id());
            data.put("name", player.name());
            data.put("colorIndex", player.colorIndex());
            data.put("score", player.score());
            data.put("from", from);
            data.put("to", result.end());
            data.put("collected", collected);
            List<Point> points = new ArrayList<>(List.of(from, result.end()));
            points.addAll(collected);
            GameEvent event = broadcaster.publish(EventType.PLAYER_MOVED, data, points);

            return new MoveResponse(from, result.end(), collected, changed,
                    playerService.toMyResponse(player, null), event.id());
        });
    }

    public MoveResponse moveBlock(Player player, Point block, Direction direction) {
        return queue.execute(() -> {
            requireOnline(player);
            byte cell = world.get(block);
            if (!world.inBounds(block.x(), block.y()) || Cell.type(cell) != CellType.COLOR) {
                throw new GameException(ErrorCode.NOT_A_COLOR_BLOCK);
            }
            Point me = player.position();
            int radius = properties.viewRadius();
            if (Math.abs(block.x() - me.x()) > radius || Math.abs(block.y() - me.y()) > radius) {
                throw new GameException(ErrorCode.BLOCK_OUT_OF_VIEW);
            }
            LocalDate today = playerService.today();
            if (player.colorMovesLeft(today, properties.dailyColorMoves()) <= 0) {
                throw new GameException(ErrorCode.DAILY_LIMIT_REACHED);
            }

            SlideResult result = Slider.slide(board(), block, direction, true);
            boolean hitsCracked = result.hit() != null && world.typeAt(result.hit().x(), result.hit().y()) == CellType.CRACKED;
            if (!result.moved() && !hitsCracked) {
                // 꼼짝도 안 하면 횟수를 쓰지 않는다
                return new MoveResponse(block, block, List.of(), List.of(),
                        playerService.toMyResponse(player, null), broadcaster.lastEventId());
            }
            player.useColorMove(today);

            List<CellChange> changed = new ArrayList<>();
            long eventId = broadcaster.lastEventId();
            if (result.moved()) {
                world.set(block, Cell.EMPTY);
                world.set(result.end(), cell);
                changed.add(change(block));
                changed.add(change(result.end()));
                Map<String, Object> data = new LinkedHashMap<>();
                data.put("by", player.id());
                data.put("from", block);
                data.put("to", result.end());
                data.put("cell", cell & 0xFF);
                eventId = broadcaster.publish(EventType.BLOCK_MOVED, data, block, result.end()).id();
            }
            changed.addAll(applyHit(result.hit()));

            return new MoveResponse(block, result.end(), List.of(), changed,
                    playerService.toMyResponse(player, null), eventId);
        });
    }

    /** 금 간 블록에 부딪히면 내구도가 1 줄고, 0이 되면 부서져 빈칸이 된다. */
    private List<CellChange> applyHit(Point hit) {
        if (hit == null || !world.inBounds(hit.x(), hit.y())) {
            return List.of();
        }
        byte cell = world.get(hit);
        if (Cell.type(cell) != CellType.CRACKED) {
            return List.of();
        }
        int durability = Cell.value(cell) - 1;
        world.set(hit, durability <= 0 ? Cell.EMPTY : Cell.of(CellType.CRACKED, durability));
        CellChange change = change(hit);
        broadcaster.publish(EventType.CELL_CHANGED, change, hit);
        return List.of(change);
    }

    private CellChange change(Point p) {
        return new CellChange(p.x(), p.y(), world.get(p) & 0xFF);
    }

    private void requireOnline(Player player) {
        if (!player.isOnline()) {
            throw new GameException(ErrorCode.PLAYER_OFFLINE);
        }
    }

    private Board board() {
        return new Board() {
            @Override
            public boolean isSolid(Point p) {
                return !world.inBounds(p.x(), p.y()) || world.typeAt(p.x(), p.y()).isSolid();
            }

            @Override
            public boolean isOccupied(Point p) {
                return players.findOnlineAt(p).isPresent();
            }

            @Override
            public boolean hasCrystal(Point p) {
                return crystals.has(p);
            }
        };
    }
}
