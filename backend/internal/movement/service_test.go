package movement

import (
	"errors"
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

type fixture struct {
	w     *world.World
	field *crystal.Field
	repo  *player.Repository
	svc   *Service
	psvc  *player.Service
	me    *player.Player
}

// 빈 3x3 청크 맵의 (40,40)에 접속한 플레이어 하나를 둔다.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	w := world.New(3, 3)
	q := world.NewQueue()
	t.Cleanup(q.Close)
	b := realtime.NewBroadcaster()
	repo := player.NewRepository()
	field := crystal.NewField()
	loc, _ := time.LoadLocation("Asia/Seoul")
	psvc := &player.Service{Players: repo, World: w, Crystals: field, Queue: q, Broadcaster: b, Location: loc, DailyMoves: 2}
	svc := &Service{World: w, Crystals: field, Players: repo, PlayerSvc: psvc, Queue: q, Broadcaster: b, ViewRadius: 10, DailyMoves: 2}
	me := player.New("p1", player.HashToken("t"), "me", 0, world.Point{X: 40, Y: 40})
	repo.Save(me)
	if err := psvc.Connect(me); err != nil {
		t.Fatal(err)
	}
	return &fixture{w: w, field: field, repo: repo, svc: svc, psvc: psvc, me: me}
}

var right, down, left = Direction{1, 0}, Direction{0, 1}, Direction{-1, 0}

func pt(x, y int) world.Point { return world.Point{X: x, Y: y} }

func code(err error) string {
	var ae *apperr.Error
	if errors.As(err, &ae) {
		return ae.Code.Name
	}
	return ""
}

func TestSlidesToWallAndCollectsCrystals(t *testing.T) {
	f := newFixture(t)
	f.w.Set(pt(45, 40), world.NewCell(world.Wall, 0))
	f.field.Add(pt(42, 40))
	r, err := f.svc.MovePlayer(f.me, right)
	if err != nil {
		t.Fatal(err)
	}
	if r.To != pt(44, 40) || len(r.Collected) != 1 || r.Collected[0] != pt(42, 40) || f.me.Crystals != 1 || r.Me.Score != 1 {
		t.Fatalf("got %+v", r)
	}
	if _, ok := f.repo.OnlineAt(pt(44, 40)); !ok {
		t.Fatal("위치 색인이 갱신되지 않았습니다")
	}
}

func TestStopsBeforeOtherPlayer(t *testing.T) {
	f := newFixture(t)
	other := player.New("p2", player.HashToken("u"), "other", 1, pt(50, 40))
	f.repo.Save(other)
	_ = f.psvc.Connect(other)
	r, _ := f.svc.MovePlayer(f.me, right)
	if r.To != pt(49, 40) {
		t.Fatalf("got %+v", r.To)
	}
}

func TestCrackedBlockBreaks(t *testing.T) {
	f := newFixture(t)
	f.w.Set(pt(43, 40), world.NewCell(world.Cracked, 2))
	f.w.Set(pt(45, 40), world.NewCell(world.Wall, 0))
	first, _ := f.svc.MovePlayer(f.me, right)
	if first.To != pt(42, 40) || f.w.Get(pt(43, 40)).Value() != 1 || len(first.ChangedCells) != 1 {
		t.Fatalf("got %+v", first)
	}
	f.svc.MovePlayer(f.me, right)
	if f.w.TypeAt(pt(43, 40)) != world.Empty {
		t.Fatal("내구도 0이면 부서져야 합니다")
	}
	if r, _ := f.svc.MovePlayer(f.me, right); r.To != pt(44, 40) {
		t.Fatalf("got %+v", r.To)
	}
}

func TestColorBlockUsesDailyMovesAndStopsBeforeCrystal(t *testing.T) {
	f := newFixture(t)
	color := world.NewCell(world.Color, 3)
	f.w.Set(pt(42, 42), color)
	f.field.Add(pt(42, 45))
	r, err := f.svc.MoveBlock(f.me, pt(42, 42), down)
	if err != nil {
		t.Fatal(err)
	}
	if r.To != pt(42, 44) || f.w.TypeAt(pt(42, 42)) != world.Empty || f.w.Get(pt(42, 44)) != color || r.Me.ColorMovesLeft != 1 {
		t.Fatalf("got %+v", r)
	}
	// 꼼짝 못 하면 횟수를 쓰지 않는다
	if r, _ := f.svc.MoveBlock(f.me, pt(42, 44), down); r.Me.ColorMovesLeft != 1 || r.To != pt(42, 44) {
		t.Fatalf("got %+v", r)
	}
	if _, err := f.svc.MoveBlock(f.me, pt(42, 44), left); err != nil {
		t.Fatal(err)
	}
	f.w.Set(pt(45, 45), color)
	if _, err := f.svc.MoveBlock(f.me, pt(45, 45), right); code(err) != "DAILY_LIMIT_REACHED" {
		t.Fatalf("got %v", err)
	}
}

func TestColorBlockRules(t *testing.T) {
	f := newFixture(t)
	if _, err := f.svc.MoveBlock(f.me, pt(41, 41), left); code(err) != "NOT_A_COLOR_BLOCK" {
		t.Fatalf("got %v", err)
	}
	f.w.Set(pt(52, 40), world.NewCell(world.Color, 0))
	if _, err := f.svc.MoveBlock(f.me, pt(52, 40), left); code(err) != "BLOCK_OUT_OF_VIEW" {
		t.Fatalf("got %v", err)
	}
}

func TestOfflinePlayerCannotMove(t *testing.T) {
	f := newFixture(t)
	off := player.New("p3", player.HashToken("v"), "off", 0, pt(60, 60))
	f.repo.Save(off)
	if _, err := f.svc.MovePlayer(off, right); code(err) != "PLAYER_OFFLINE" {
		t.Fatalf("got %v", err)
	}
}

func TestParseDirection(t *testing.T) {
	if d, ok := ParseDirection("UP"); !ok || d != (Direction{0, -1}) {
		t.Fatal(d)
	}
	if _, ok := ParseDirection("NORTH"); ok {
		t.Fatal("unknown direction accepted")
	}
}
