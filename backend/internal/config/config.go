// Package config 는 환경 변수로 게임 설정을 읽는다. 이름은 Spring Boot 버전과 같다.
package config

import (
	"os"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata" // 컨테이너에 tzdata 가 없어도 Asia/Seoul 을 쓸 수 있게

	"github.com/thepackour/aether-labens/backend/internal/auth"
)

type Config struct {
	Port             string
	WorldSeed        int64
	WidthChunks      int
	HeightChunks     int
	ViewRadius       int
	DailyColorMoves  int
	DailyCrystals    int
	Bots             int    // 맵을 돌아다니는 AI 플레이어의 최대 수. 0 이면 끈다
	EventKind        string // 비어 있지 않으면 이 종류의 구역 이벤트만 열린다(로컬 확인용)
	Location         *time.Location
	AllowedOrigins   []string
	SnapshotInterval time.Duration
	// ExpansionNeedsGoogle 이면 구글 계정을 연결한 사람만 맵 확장에 보탤 수 있다. 구글 로그인이 꺼져 있으면 쓰지 않는다.
	ExpansionNeedsGoogle bool

	// DB_URL 은 jdbc:mysql://host:3306/db 형식(Spring 버전과 같은 Secret)도 받는다. 비우면 메모리만 쓴다.
	DBURL      string
	DBUsername string
	DBPassword string

	// GoogleClientID 가 비어 있으면 구글 로그인을 끄고 게스트로만 플레이한다.
	GoogleClientID string
	GoogleCertsURL string // 테스트에서만 바꾼다
}

func Load() Config {
	loc, err := time.LoadLocation("Asia/Seoul")
	if err != nil {
		loc = time.UTC
	}
	return Config{
		Port:             env("PORT", "8080"),
		WorldSeed:        int64(envInt("GAME_WORLD_SEED", 20261216)),
		WidthChunks:      envInt("GAME_WIDTH_CHUNKS", 3),
		HeightChunks:     envInt("GAME_HEIGHT_CHUNKS", 3),
		ViewRadius:       10,
		DailyColorMoves:  envInt("GAME_DAILY_COLOR_MOVES", 10),
		DailyCrystals:    envInt("GAME_DAILY_CRYSTALS", 150),
		Bots:             envCount("GAME_BOTS", 3),
		EventKind:        strings.TrimSpace(os.Getenv("GAME_EVENT_KIND")),
		Location:         loc,
		AllowedOrigins:   splitList(os.Getenv("GAME_ALLOWED_ORIGINS")),
		SnapshotInterval: time.Duration(envInt("GAME_SNAPSHOT_INTERVAL_MS", 3000)) * time.Millisecond,
		DBURL:            os.Getenv("DB_URL"),
		DBUsername:       os.Getenv("DB_USERNAME"),
		DBPassword:       os.Getenv("DB_PASSWORD"),
		GoogleClientID:   strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID")),
		GoogleCertsURL:   auth.GoogleCertsURL,

		ExpansionNeedsGoogle: env("GAME_EXPANSION_GOOGLE_ONLY", "true") != "false",
	}
}

func env(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func envInt(key string, def int) int {
	v, err := strconv.Atoi(strings.TrimSpace(os.Getenv(key)))
	if err != nil || v <= 0 {
		return def
	}
	return v
}

// envCount 는 0 도 받는다. 0 으로 끌 수 있는 설정에 쓴다.
func envCount(key string, def int) int {
	v, err := strconv.Atoi(strings.TrimSpace(os.Getenv(key)))
	if err != nil || v < 0 {
		return def
	}
	return v
}

func splitList(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}
