package com.aetherlabens.domain.player.api;

import com.aetherlabens.domain.player.application.PlayerService;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.player.dto.CreatePlayerRequest;
import com.aetherlabens.domain.player.dto.MyPlayerResponse;
import com.aetherlabens.global.auth.CurrentPlayer;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/players")
public class PlayerController {

    private final PlayerService playerService;

    public PlayerController(PlayerService playerService) {
        this.playerService = playerService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MyPlayerResponse create(@Valid @RequestBody CreatePlayerRequest request) {
        return playerService.create(request.name());
    }

    @GetMapping("/me")
    public MyPlayerResponse me(@CurrentPlayer Player player) {
        return playerService.me(player);
    }
}
