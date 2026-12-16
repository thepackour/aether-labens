package com.aetherlabens.domain.realtime.domain;

public enum EventType {
    PLAYER_JOINED("player-joined"),
    PLAYER_LEFT("player-left"),
    PLAYER_MOVED("player-moved"),
    CELL_CHANGED("cell-changed"),
    BLOCK_MOVED("block-moved"),
    /** 클라이언트가 청크를 통째로 다시 받아야 할 때. */
    RESYNC("resync");

    private final String wireName;

    EventType(String wireName) {
        this.wireName = wireName;
    }

    public String wireName() {
        return wireName;
    }
}
