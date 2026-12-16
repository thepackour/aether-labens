package com.aetherlabens.domain.movement.api;

import com.aetherlabens.domain.movement.application.MovementService;
import com.aetherlabens.domain.movement.dto.BlockMoveRequest;
import com.aetherlabens.domain.movement.dto.MoveRequest;
import com.aetherlabens.domain.movement.dto.MoveResponse;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.world.domain.Point;
import com.aetherlabens.global.auth.CurrentPlayer;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/moves")
public class MovementController {

    private final MovementService movementService;

    public MovementController(MovementService movementService) {
        this.movementService = movementService;
    }

    /** 내 캐릭터를 미끄러뜨린다. */
    @PostMapping("/player")
    public MoveResponse movePlayer(@CurrentPlayer Player player, @Valid @RequestBody MoveRequest request) {
        return movementService.movePlayer(player, request.direction());
    }

    /** 카메라 안에 보이는 색상 블록을 미끄러뜨린다. 일일 횟수가 차감된다. */
    @PostMapping("/block")
    public MoveResponse moveBlock(@CurrentPlayer Player player, @Valid @RequestBody BlockMoveRequest request) {
        return movementService.moveBlock(player, new Point(request.x(), request.y()), request.direction());
    }
}
