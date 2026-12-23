package com.aetherlabens.domain.player.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.time.LocalDate;

/**
 * 플레이어. 상태 변경은 WorldCommandQueue 스레드에서만 하고,
 * 다른 스레드(SSE 필터 등)는 volatile 필드를 읽기만 한다.
 * 저장할 값이 바뀌면 dirty 가 켜지고, 주기적인 스냅샷 저장이 DB 에 쓴다.
 */
public class Player {

    private final String id;
    /** 토큰 원문은 저장하지 않고 SHA-256 해시만 둔다. */
    private final String tokenHash;
    private final String name;
    private final int colorIndex;

    private volatile Point position;
    private volatile int crystals;
    private volatile int colorMovesUsed;
    private volatile LocalDate colorMovesDate;
    private volatile int connections;
    private volatile boolean dirty;

    public Player(String id, String tokenHash, String name, int colorIndex, Point position) {
        this(id, tokenHash, name, colorIndex, position, 0, 0, null);
        this.dirty = true;
    }

    /** DB 에서 불러올 때. */
    public Player(String id, String tokenHash, String name, int colorIndex, Point position,
                  int crystals, int colorMovesUsed, LocalDate colorMovesDate) {
        this.id = id;
        this.tokenHash = tokenHash;
        this.name = name;
        this.colorIndex = colorIndex;
        this.position = position;
        this.crystals = crystals;
        this.colorMovesUsed = colorMovesUsed;
        this.colorMovesDate = colorMovesDate;
    }

    public String id() {
        return id;
    }

    public String tokenHash() {
        return tokenHash;
    }

    public String name() {
        return name;
    }

    public int colorIndex() {
        return colorIndex;
    }

    public Point position() {
        return position;
    }

    public void moveTo(Point position) {
        if (!position.equals(this.position)) {
            this.position = position;
            dirty = true;
        }
    }

    public int crystals() {
        return crystals;
    }

    /** 캐릭터 원소(수소 → 헬륨 → …)를 정하는 점수. 지금은 모은 재화 수가 곧 점수다. */
    public int score() {
        return crystals;
    }

    public void addCrystals(int amount) {
        if (amount != 0) {
            this.crystals += amount;
            dirty = true;
        }
    }

    public int colorMovesUsed() {
        return colorMovesUsed;
    }

    public LocalDate colorMovesDate() {
        return colorMovesDate;
    }

    public boolean isOnline() {
        return connections > 0;
    }

    /** @return 이번 연결로 처음 접속 상태가 되었는지 */
    public boolean connect() {
        connections++;
        return connections == 1;
    }

    /** @return 이번 연결 해제로 접속이 완전히 끊겼는지 */
    public boolean disconnect() {
        if (connections == 0) {
            return false;
        }
        connections--;
        return connections == 0;
    }

    /** 오늘 남은 색상 블록 이동 횟수. 날짜가 바뀌면 다시 채워진다. */
    public int colorMovesLeft(LocalDate today, int dailyLimit) {
        if (!today.equals(colorMovesDate)) {
            return dailyLimit;
        }
        return Math.max(0, dailyLimit - colorMovesUsed);
    }

    public void useColorMove(LocalDate today) {
        if (!today.equals(colorMovesDate)) {
            colorMovesDate = today;
            colorMovesUsed = 0;
        }
        colorMovesUsed++;
        dirty = true;
    }

    public void markDirty() {
        dirty = true;
    }

    /** 저장할 변경이 있었는지 확인하고 표시를 지운다. */
    public boolean takeDirty() {
        boolean was = dirty;
        dirty = false;
        return was;
    }
}
