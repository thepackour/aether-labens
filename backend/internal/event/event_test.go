package event

import (
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

func pt(x, y int) world.Point { return world.Point{X: x, Y: y} }

// 큐 없이 한 고루틴에서 부르므로 tick 에 시각을 직접 넣어 시간을 흘려보낸다.
func newService() *Service {
	w, repo := world.New(3, 3), player.NewRepository()
	return &Service{World: w, Crystals: crystal.NewField(), Players: repo, Only: "crystals",
		Broadcaster: realtime.NewBroadcaster(), PlayerSvc: &player.Service{Location: time.UTC, DailyMoves: 10}}
}

func join(s *Service, id string, at world.Point) *player.Player {
	p := player.New(id, id, id, 0, at)
	s.Players.Save(p)
	p.Connect()
	s.Players.Reindex(p, nil)
	return p
}

func move(s *Service, p *player.Player, to world.Point) {
	from := p.Position()
	p.MoveTo(to)
	s.Players.Reindex(p, &from)
}

func anyCrystal(s *Service) world.Point {
	for c := range s.now.crystals {
		return c
	}
	panic("no crystal")
}

func TestOnlyPlayersInsideAfterOneMinuteTakePart(t *testing.T) {
	s := newService()
	opener := join(s, "opener", pt(40, 40))
	late := join(s, "late", pt(80, 80))
	leaver := join(s, "leaver", pt(41, 41))
	if err := s.Open(opener.Position(), nil); err != nil {
		t.Fatal(err)
	}
	start := s.now.deadline.Add(-GatherTime)

	move(s, leaver, pt(5, 5))
	friend := join(s, "friend", pt(48, 48)) // 구역의 맨 끝 칸
	s.Tick(start.Add(59 * time.Second))
	if s.now.phase != Gathering || s.now.gathered != 2 || len(s.now.crystals) != 0 {
		t.Fatalf("before a minute: %+v", s.state())
	}
	s.Tick(start.Add(60 * time.Second))
	if st := s.state(); st.Phase != Running || len(st.Players) != 2 || len(st.Crystals) != crystalsBase+2*crystalsPerPlayer {
		t.Fatalf("after a minute: %+v", st)
	}
	if _, ok := friend.Achievements().Unlocked[player.Interference]; !ok {
		t.Fatal("participant should unlock interference")
	}
	if len(late.Achievements().Unlocked) != 0 {
		t.Fatal("outsider should not unlock anything")
	}
	for c := range s.now.crystals {
		if c.X < 32 || c.X > 48 || c.Y < 32 || c.Y > 48 {
			t.Fatalf("crystal outside the zone: %v", c)
		}
	}

	// 시작한 뒤에 들어온 사람은 줍지 못한다
	c := anyCrystal(s)
	move(s, late, pt(39, 39))
	if got := s.Collect(late, c); got != nil || !s.HasCrystal(c) {
		t.Fatalf("late player collected %v", got)
	}
	if got := s.Collect(friend, c, pt(0, 0)); len(got) != 1 || s.HasCrystal(c) {
		t.Fatalf("collected %v", got)
	}
	if st := s.state(); st.Players[0].ID != "friend" || st.Players[0].Count != 1 {
		t.Fatalf("ranking %+v", st.Players)
	}

	s.Tick(start.Add(GatherTime + crystalTime))
	if s.now != nil || s.HasCrystal(c) {
		t.Fatal("event should be over")
	}
}

func TestEndsWhenEveryCrystalIsTaken(t *testing.T) {
	s := newService()
	p := join(s, "p", pt(40, 40))
	_ = s.Open(p.Position(), nil)
	s.Tick(s.now.deadline)
	all := s.state().Crystals
	if got := s.Collect(p, all...); len(got) != len(all) || s.now != nil {
		t.Fatalf("collected %d of %d, event %v", len(got), len(all), s.now)
	}
}

func TestCancelledWhenNobodyComes(t *testing.T) {
	s := newService()
	p := join(s, "p", pt(40, 40))
	refunds := 0
	_ = s.Open(p.Position(), func() { refunds++ })
	move(s, p, pt(80, 80))
	s.Tick(s.now.deadline)
	if s.now != nil || refunds != 1 {
		t.Fatalf("event %v, refunds %d", s.now, refunds)
	}
}

func TestZoneStaysInsideTheMap(t *testing.T) {
	for _, at := range []world.Point{pt(1, 1), pt(94, 94)} {
		s := newService()
		_ = s.Open(at, nil)
		if o := s.now.origin; o.X < 0 || o.Y < 0 || o.X+ZoneSize > 96 || o.Y+ZoneSize > 96 {
			t.Fatalf("zone at %v", o)
		}
	}
}

func TestOpensByItselfEveryHalfHourWhenSomeoneIsOnline(t *testing.T) {
	s := newService()
	at := time.Date(2026, 12, 24, 3, 10, 0, 0, time.FixedZone("KST", 9*60*60))
	half := time.Date(2026, 12, 24, 3, 30, 0, 0, at.Location())
	s.Tick(at) // 서버가 켜지자마자 열리지는 않는다
	s.Tick(half)
	if s.now != nil {
		t.Fatal("opened with nobody online")
	}
	join(s, "p", pt(40, 40))
	s.Tick(half.Add(AutoInterval - time.Second))
	if s.now != nil {
		t.Fatal("opened early")
	}
	s.Tick(half.Add(AutoInterval))
	if s.now == nil || s.now.phase != Gathering {
		t.Fatalf("event %+v", s.now)
	}
	// 열려 있는 동안 다음 때가 되면 건너뛴다
	s.now.deadline = half.Add(3 * AutoInterval)
	id := s.now.id
	s.Tick(half.Add(2 * AutoInterval))
	if s.now == nil || s.now.id != id {
		t.Fatalf("event %+v", s.now)
	}
}
