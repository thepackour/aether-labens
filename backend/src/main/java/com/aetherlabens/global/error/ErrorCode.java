package com.aetherlabens.global.error;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
    INVALID_INPUT(HttpStatus.BAD_REQUEST, "잘못된 요청입니다."),
    UNAUTHORIZED(HttpStatus.UNAUTHORIZED, "플레이어 토큰이 없거나 올바르지 않습니다."),
    PLAYER_NOT_FOUND(HttpStatus.NOT_FOUND, "플레이어를 찾을 수 없습니다."),
    PLAYER_OFFLINE(HttpStatus.CONFLICT, "접속 중인 플레이어만 움직일 수 있습니다. 스트림에 먼저 연결하세요."),
    CHUNK_NOT_FOUND(HttpStatus.NOT_FOUND, "청크를 찾을 수 없습니다."),
    NOT_A_COLOR_BLOCK(HttpStatus.BAD_REQUEST, "색상 블록이 아닙니다."),
    BLOCK_OUT_OF_VIEW(HttpStatus.BAD_REQUEST, "카메라 안에 보이는 색상 블록만 움직일 수 있습니다."),
    DAILY_LIMIT_REACHED(HttpStatus.TOO_MANY_REQUESTS, "오늘 색상 블록 이동 횟수를 모두 썼습니다."),
    WORLD_BUSY(HttpStatus.SERVICE_UNAVAILABLE, "서버가 바쁩니다. 잠시 후 다시 시도하세요.");

    private final HttpStatus status;
    private final String message;

    ErrorCode(HttpStatus status, String message) {
        this.status = status;
        this.message = message;
    }

    public HttpStatus status() {
        return status;
    }

    public String message() {
        return message;
    }
}
