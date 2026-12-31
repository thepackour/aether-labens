package app

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/config"
	"github.com/thepackour/aether-labens/backend/internal/movement"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/shop"
)

func testConfig() config.Config {
	loc, _ := time.LoadLocation("Asia/Seoul")
	return config.Config{Port: "0", WorldSeed: 20261216, WidthChunks: 3, HeightChunks: 3, ViewRadius: 10,
		DailyColorMoves: 10, DailyCrystals: 150, Location: loc, SnapshotInterval: time.Hour}
}

func newServer(t *testing.T, cfg config.Config) (*App, *httptest.Server) {
	t.Helper()
	a, err := New(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(a.Handler())
	t.Cleanup(func() { srv.Close(); a.Close() })
	return a, srv
}

func call(t *testing.T, method, url, token, body string) (int, map[string]any) {
	t.Helper()
	req, _ := http.NewRequest(method, url, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func TestAPI(t *testing.T) {
	a, srv := newServer(t, testConfig())

	if status, body := call(t, "GET", srv.URL+"/actuator/health", "", ""); status != 200 || body["status"] != "UP" {
		t.Fatalf("health %d %v", status, body)
	}
	if _, body := call(t, "GET", srv.URL+"/api/world", "", ""); body["chunkSize"] != 32.0 || body["viewRadius"] != 10.0 {
		t.Fatalf("world %v", body)
	}
	status, chunk := call(t, "GET", srv.URL+"/api/world/chunks/1/1", "", "")
	if status != 200 || len(chunk["cells"].(string)) != 1368 || chunk["players"] == nil || chunk["crystals"] == nil {
		t.Fatalf("chunk %d %v", status, chunk)
	}
	if status, body := call(t, "GET", srv.URL+"/api/world/chunks/9/9", "", ""); status != 404 || body["code"] != "CHUNK_NOT_FOUND" {
		t.Fatalf("missing chunk %d %v", status, body)
	}

	if status, body := call(t, "POST", srv.URL+"/api/players", "", `{"name":"  "}`); status != 400 || body["code"] != "INVALID_INPUT" {
		t.Fatalf("blank name %d %v", status, body)
	}
	if status, _ := call(t, "POST", srv.URL+"/api/players", "", `{"name":"12345678901234567"}`); status != 400 {
		t.Fatalf("long name %d", status)
	}
	status, created := call(t, "POST", srv.URL+"/api/players", "", `{"name":" 별빛 "}`)
	if status != 201 || created["name"] != "별빛" || created["token"] == nil || created["colorMovesLeft"] != 10.0 {
		t.Fatalf("create %d %v", status, created)
	}
	token := created["token"].(string)

	if status, body := call(t, "GET", srv.URL+"/api/players/me", "", ""); status != 401 || body["code"] != "UNAUTHORIZED" {
		t.Fatalf("no token %d %v", status, body)
	}
	if status, body := call(t, "GET", srv.URL+"/api/players/me", token, ""); status != 200 || body["token"] != nil || body["id"] != created["id"] {
		t.Fatalf("me %d %v", status, body)
	}
	if status, body := call(t, "POST", srv.URL+"/api/moves/player", token, `{"direction":"UP"}`); status != 409 || body["code"] != "PLAYER_OFFLINE" {
		t.Fatalf("offline %d %v", status, body)
	}

	// 스트림에 붙으면 접속 상태가 되고 hello 를 받는다
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", srv.URL+"/api/stream?token="+token, nil)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
		t.Fatalf("content-type %q", ct)
	}
	events := make(chan string, 16)
	go func() {
		sc := bufio.NewScanner(resp.Body)
		for sc.Scan() {
			if name, ok := strings.CutPrefix(sc.Text(), "event:"); ok {
				events <- name
			}
		}
	}()
	expectEvent(t, events, "hello")

	if status, body := call(t, "POST", srv.URL+"/api/moves/player", token, `{"direction":"SIDEWAYS"}`); status != 400 {
		t.Fatalf("bad direction %d %v", status, body)
	}
	status, moved := call(t, "POST", srv.URL+"/api/moves/player", token, `{"direction":"UP"}`)
	if status != 200 || moved["collected"] == nil || moved["changedCells"] == nil || moved["eventId"] == nil {
		t.Fatalf("move %d %v", status, moved)
	}
	// 시작 위치가 무작위라, 금 간 블록에 부딪히면 cell-changed 가 먼저 온다
	expectEvent(t, events, "player-moved", "cell-changed")

	p, _ := a.Players.ByID(created["id"].(string))
	_ = a.Queue.Run(func() error { p.Unlock(player.FirstGoal); p.Unlock(player.QuantumLeap); return nil })
	if _, body := call(t, "GET", srv.URL+"/api/players/me", token, ""); !reflect.DeepEqual(body["newAchievements"], []any{"first-goal", "quantum-leap"}) {
		t.Fatalf("new achievements %v", body["newAchievements"])
	}
	// 업적 보상 5+20개로 순위에 오른다. 결정을 얻지 않은 사람은 세지 않는다
	call(t, "POST", srv.URL+"/api/players", "", `{"name":"구경꾼"}`)
	if status, body := call(t, "GET", srv.URL+"/api/ranking", token, ""); status != 200 || body["total"] != 1.0 ||
		body["me"].(map[string]any)["rank"] != 1.0 || body["me"].(map[string]any)["earned"].(float64) < 25 {
		t.Fatalf("ranking %d %v", status, body)
	}
	if status, body := call(t, "POST", srv.URL+"/api/achievements/seen", token, `{"ids":["first-goal"]}`); status != 200 {
		t.Fatalf("seen %d %v", status, body)
	}
	if _, body := call(t, "GET", srv.URL+"/api/players/me", token, ""); !reflect.DeepEqual(body["newAchievements"], []any{"quantum-leap"}) {
		t.Fatalf("new achievements %v", body["newAchievements"])
	}
	if status, body := call(t, "GET", srv.URL+"/api/achievements", token, ""); status != 200 || len(body["unlocked"].(map[string]any)) != 2 || body["collected"] == nil {
		t.Fatalf("achievements %d %v", status, body)
	}

	if status, body := call(t, "POST", srv.URL+"/api/moves/block", token, `{"x":0,"y":0,"direction":"UP"}`); status != 400 || body["code"] != "NOT_A_COLOR_BLOCK" {
		t.Fatalf("block %d %v", status, body)
	}
	if status, _ := call(t, "GET", srv.URL+"/api/stream?token=nope", "", ""); status != 401 {
		t.Fatalf("stream bad token %d", status)
	}
}

// 로그인하지 않아도 맵을 구경할 수 있고, 구경꾼은 접속자로 세지 않는다.
func TestWatch(t *testing.T) {
	a, srv := newServer(t, testConfig())
	if status, body := call(t, "GET", srv.URL+"/api/featured", "", ""); status != 200 || body["player"] != nil {
		t.Fatalf("nobody online %d %v", status, body)
	}
	if status, body := call(t, "GET", srv.URL+"/api/stream/watch?cx=9&cy=9", "", ""); status != 404 || body["code"] != "CHUNK_NOT_FOUND" {
		t.Fatalf("missing chunk stream %d %v", status, body)
	}

	var players []*player.Player
	for _, name := range []string{"하나", "둘"} {
		_, created := call(t, "POST", srv.URL+"/api/players", "", `{"name":"`+name+`"}`)
		p, _ := a.Players.ByID(created["id"].(string))
		if err := a.PlayerSvc.Connect(p); err != nil {
			t.Fatal(err)
		}
		players = append(players, p)
	}
	for _, p := range players {
		// 한 방향은 막혀 있을 수 있다
		from := p.Position()
		for _, d := range []string{"UP", "DOWN", "LEFT", "RIGHT"} {
			dir, _ := movement.ParseDirection(d)
			if _, err := a.Movement.MovePlayer(p, dir); err != nil {
				t.Fatal(err)
			}
			if p.Position() != from {
				break
			}
		}
		_, body := call(t, "GET", srv.URL+"/api/featured", "", "")
		if got := body["player"].(map[string]any)["id"]; got != p.ID {
			t.Fatalf("featured %v, want %s", got, p.Name)
		}
	}

	at := players[0].Position()
	last := players[1].Position()
	_, view := call(t, "GET", srv.URL+"/api/spectate", "", "")
	if got := view["at"]; !reflect.DeepEqual(got, map[string]any{"x": float64(last.X), "y": float64(last.Y)}) {
		t.Fatalf("spectate at %v, want %v", got, last)
	}
	shown := false
	for _, c := range view["chunks"].([]any) {
		c := c.(map[string]any)
		if c["cx"] == float64(last.ChunkX()) && c["cy"] == float64(last.ChunkY()) {
			shown = len(c["players"].([]any)) > 0
		}
	}
	if !shown || view["lastEventId"] == nil || view["world"] == nil || view["event"] != nil {
		t.Fatalf("spectate %v", view)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", fmt.Sprintf("%s/api/stream/watch?cx=%d&cy=%d", srv.URL, at.ChunkX(), at.ChunkY()), nil)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	events := make(chan string, 16)
	go func() {
		sc := bufio.NewScanner(resp.Body)
		for sc.Scan() {
			if name, ok := strings.CutPrefix(sc.Text(), "event:"); ok {
				events <- name
			}
		}
	}()
	expectEvent(t, events, "hello")
	up, _ := movement.ParseDirection("UP")
	if _, err := a.Movement.MovePlayer(players[0], up); err != nil {
		t.Fatal(err)
	}
	expectEvent(t, events, "player-moved", "cell-changed")
	if n := len(a.Players.Online()); n != 2 {
		t.Fatalf("online %d, want 2", n)
	}
	a.PlayerSvc.Disconnect(players[0])
	expectEvent(t, events, "player-left")
}

// expectEvent 는 want 이벤트를 기다린다. 그 전에 오는 skip 이벤트는 넘긴다.
func expectEvent(t *testing.T, events <-chan string, want string, skip ...string) {
	t.Helper()
	timeout := time.After(3 * time.Second)
	for {
		select {
		case got := <-events:
			if got == want {
				return
			}
			if !slices.Contains(skip, got) {
				t.Fatalf("event %q, want %q", got, want)
			}
		case <-timeout:
			t.Fatalf("no %q event", want)
		}
	}
}

func TestCORS(t *testing.T) {
	cfg := testConfig()
	cfg.AllowedOrigins = []string{"https://game.example"}
	_, srv := newServer(t, cfg)
	req, _ := http.NewRequest("OPTIONS", srv.URL+"/api/players", nil)
	req.Header.Set("Origin", "https://game.example")
	req.Header.Set("Access-Control-Request-Method", "POST")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.Header.Get("Access-Control-Allow-Origin") != "https://game.example" {
		t.Fatalf("headers %v", resp.Header)
	}
}

// MYSQL_TEST_DSN 이 있으면 실제 MySQL 에 저장하고 다시 불러와 본다.
// 예: MYSQL_TEST_DSN='jdbc:mysql://127.0.0.1:3306/aether_test' MYSQL_TEST_USER=root
func TestPersistenceRoundTrip(t *testing.T) {
	dsn := os.Getenv("MYSQL_TEST_DSN")
	if dsn == "" {
		t.Skip("MYSQL_TEST_DSN 이 없어 건너뜁니다")
	}
	cfg := testConfig()
	cfg.DBURL, cfg.DBUsername, cfg.DBPassword = dsn, os.Getenv("MYSQL_TEST_USER"), os.Getenv("MYSQL_TEST_PASSWORD")

	a, err := New(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	created, err := a.PlayerSvc.Create("저장")
	if err != nil {
		t.Fatal(err)
	}
	p, _ := a.Players.ByID(created.ID)
	if err := a.PlayerSvc.Connect(p); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Movement.MovePlayer(p, movement.Direction{DX: 1}); err != nil {
		t.Fatal(err)
	}
	_ = a.Queue.Run(func() error {
		p.UseColorMove(a.PlayerSvc.Today())
		p.Unlock(player.FirstGoal)
		p.AddProton()
		p.AddNeutron()
		p.AddNeutron()
		p.Fuse()
		p.AddElectron()
		p.AddEnergy(player.VisibleEnergy, 1)
		p.SetLook(player.Look{Proton: 3, Effect: 1, Trail: 1})
		p.AddEnergy("radio", 2)
		p.AddGlow(p.Position())
		return nil
	})
	// 맵 확장에 셋이 보태면 넓어진 크기와 내용도 함께 저장된다
	for _, name := range []string{"하나", "둘", "셋"} {
		c, err := a.PlayerSvc.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		q, _ := a.Players.ByID(c.ID)
		q.AddCrystals(100)
		if _, err := a.Shop.Buy(q, shop.DarkEnergy); err != nil {
			t.Fatal(err)
		}
	}
	if a.World.WidthChunks() != 4 {
		t.Fatalf("width %d", a.World.WidthChunks())
	}
	p.SetFundedAt(12)
	// 서버는 켜질 때 모자란 색 칸을 아무 데나 채운다. 새 구역이 그때 바뀌지 않게 미리 채워 둔다
	if err := a.Movement.EnsureGoals(); err != nil {
		t.Fatal(err)
	}
	newChunk := a.World.Chunk(3, 1).Bytes()
	itemsBefore, achievementsBefore := p.Items(), p.Achievements()
	crystalsBefore := a.Crystals.Len()
	pos := p.Position()
	a.Close() // 종료 전 저장

	b, err := New(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	q, ok := b.Players.ByID(created.ID)
	if !ok || q.Position() != pos || q.Name != "저장" || q.Element() != 2 || q.ColorMovesLeft(b.PlayerSvc.Today(), 10) != 9 {
		t.Fatalf("restored %+v", q)
	}
	if !reflect.DeepEqual(q.Items(), itemsBefore) {
		t.Fatalf("items %+v != %+v", q.Items(), itemsBefore)
	}
	if !reflect.DeepEqual(q.Achievements(), achievementsBefore) || len(achievementsBefore.Unlocked) < 2 {
		t.Fatalf("achievements %+v != %+v", q.Achievements(), achievementsBefore)
	}
	if b.Crystals.Len() != crystalsBefore {
		t.Fatalf("crystals %d != %d", b.Crystals.Len(), crystalsBefore)
	}
	if b.World.WidthChunks() != 4 || b.World.HeightChunks() != 3 || !bytes.Equal(b.World.Chunk(3, 1).Bytes(), newChunk) {
		t.Fatalf("넓어진 맵이 그대로 돌아오지 않았습니다: %dx%d", b.World.WidthChunks(), b.World.HeightChunks())
	}
	if r, err := b.Shop.List(q); err != nil || r.Expansion.Funded != 1 || !r.Expansion.Joined {
		t.Fatalf("expansion %+v %v", r.Expansion, err)
	}
	if _, ok := b.Players.ByTokenHash(q.TokenHash); !ok {
		t.Fatal("token index")
	}
}
