package com.aetherlabens.domain.realtime.api;

import com.aetherlabens.domain.player.application.PlayerService;
import com.aetherlabens.domain.player.domain.Player;
import com.aetherlabens.domain.realtime.application.EventBroadcaster;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 서버 → 클라이언트 실시간 스트림(SSE).
 * EventSource 는 헤더를 못 붙이므로 토큰은 쿼리로 받는다.
 * 브라우저가 자동으로 다시 연결하면 Last-Event-ID 헤더로 놓친 이벤트부터 이어 받는다.
 */
@RestController
@RequestMapping("/api/stream")
public class StreamController {

    private final PlayerService playerService;
    private final EventBroadcaster broadcaster;

    public StreamController(PlayerService playerService, EventBroadcaster broadcaster) {
        this.playerService = playerService;
        this.broadcaster = broadcaster;
    }

    @GetMapping(produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@RequestParam String token,
                             @RequestParam(required = false) Long lastEventId,
                             @RequestHeader(name = "Last-Event-ID", required = false) Long lastEventIdHeader) {
        Player player = playerService.authenticate(token);
        Long resumeFrom = lastEventIdHeader != null ? lastEventIdHeader : lastEventId;
        // 접속 처리를 먼저 끝내야, 연결이 곧바로 끊겨도 접속 수가 꼬이지 않는다.
        playerService.connect(player);
        return broadcaster.subscribe(player, resumeFrom, playerService::disconnect);
    }
}
