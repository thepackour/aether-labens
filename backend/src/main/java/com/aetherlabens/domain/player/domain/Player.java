package com.aetherlabens.domain.player.domain;

import com.aetherlabens.domain.world.domain.Point;
import java.time.LocalDate;

/**
 * 플레이어. 상태 변경은 WorldCommandQueue 스레드에서만 하고,
 * 다른 스레드(SSE 필터 등)는 volatile 필드를 읽기만 한다.
 */
public class Player {

    private final String id;
    private final String token;
    private final String name;
    private final int colorIndex;

    private volatile Point position;
    private volatile int crystals;
    private volatile int colorMovesUsed;
    private volatile LocalDate colorMovesDate;
    private volatile int connections;

    public Player(String id, String token, String name, int colorIndex, Point position) {
        this.id = id;
        this.token = token;
        this.name = name;
        this.colorIndex = colorIndex;
        this.position = position;
    }

    public String id() {
        return id;
    }

    public String token() {
        return token;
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
        this.position = position;
    }

    public int crystals() {
        return crystals;
    }

    public void addCrystals(int amount) {
        this.crystals += amount;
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
    }
}
