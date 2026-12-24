package player

import (
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

func newAwayService(t *testing.T) *Service {
	t.Helper()
	q := world.NewQueue()
	t.Cleanup(q.Close)
	return &Service{Players: NewRepository(), World: world.New(3, 3), Crystals: crystal.NewField(), Queue: q,
		Broadcaster: realtime.NewBroadcaster(), Location: time.UTC}
}

func TestAwayAtFollowsConnections(t *testing.T) {
	s := newAwayService(t)
	at, next := world.Point{X: 40, Y: 40}, world.Point{X: 41, Y: 40}
	p, q := New("p", "p", "p", 0, at), New("q", "q", "q", 0, at)
	s.Players.Save(p)
	s.Players.Save(p) // 두 번 저장해도 한 명이다
	s.Players.Save(q)

	_ = s.Connect(p)
	if !s.Players.AwayAt(at) {
		t.Fatal("같은 칸으로 돌아올 다른 플레이어가 남아 있다")
	}
	s.Relocate(p, next, nil)
	_ = s.Connect(q)
	if s.Players.AwayAt(at) || s.Players.AwayAt(next) {
		t.Fatal("모두 접속했으면 비워 둘 칸이 없다")
	}
	s.Disconnect(p)
	for range 100 {
		if s.Players.AwayAt(next) {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("나간 자리를 기억해야 한다")
}

func TestReconnectsAtNearestFreeCell(t *testing.T) {
	s := newAwayService(t)
	at := world.Point{X: 40, Y: 40}
	p := New("p", "p", "p", 0, at)
	s.Players.Save(p)
	wall := world.NewCell(world.Wall, 0)
	s.World.Set(at, world.NewCell(world.Color, 0))
	// 바로 위 칸은 비었지만 사방이 막혔고, 나머지 옆 칸은 벽이다
	for _, w := range []world.Point{{X: 39, Y: 39}, {X: 41, Y: 39}, {X: 40, Y: 38}, {X: 39, Y: 40}, {X: 40, Y: 41}} {
		s.World.Set(w, wall)
	}
	if err := s.Connect(p); err != nil {
		t.Fatal(err)
	}
	if got := p.Position(); got != (world.Point{X: 41, Y: 40}) {
		t.Fatalf("got %v", got)
	}
	if on, ok := s.Players.OnlineAt(p.Position()); !ok || on != p {
		t.Fatal("위치 색인이 갱신되지 않았습니다")
	}
}

func TestBotsLeaveNoAwayCell(t *testing.T) {
	s := newAwayService(t)
	at := world.Point{X: 40, Y: 40}
	b := New("b", "b", "b", 0, at)
	b.Bot = true
	s.Join(b, at)
	s.Leave(b)
	if s.Players.AwayAt(at) || len(s.Players.awayAt) != 0 {
		t.Fatal("AI 플레이어가 나간 자리는 비워 둘 필요가 없다")
	}
}
