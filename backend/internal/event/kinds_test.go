package event

import (
	"errors"
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// open 은 only 종류의 이벤트를 (40,40)에서 열고, 모집이 끝난 때까지 보낸다. 구역은 (32,32)~(48,48)이다.
func open(t *testing.T, s *Service, only string) {
	t.Helper()
	// 처음 참여해서 받는 업적 보상이 이벤트 보상에 섞이지 않게 이미 달성한 것으로 둔다
	for _, p := range s.Players.All() {
		p.RestoreAchievements(player.Achievements{Unlocked: map[string]time.Time{player.Interference: {}}})
	}
	s.Only = only
	if err := s.Open(pt(40, 40), nil); err != nil {
		t.Fatal(err)
	}
	s.Tick(s.now.deadline)
}

// slideTo 는 p 가 한 번 움직여 to 에 멈춘 것처럼 한다.
func slideTo(s *Service, p *player.Player, to world.Point) *world.Point {
	move(s, p, to)
	return s.Moved(p)
}

// maze 는 목표 칸을 놓을 수 있게 벽을 몇 개 둔 구역이다.
func maze(t *testing.T) *Service {
	t.Helper()
	s := newService()
	for _, w := range []world.Point{pt(36, 32), pt(48, 40), pt(40, 45), pt(33, 47), pt(44, 36), pt(38, 38)} {
		s.World.Set(w, world.NewCell(world.Wall, 0))
	}
	s.Queue = world.NewQueue()
	t.Cleanup(s.Queue.Close)
	return s
}

func moves(s *Service, p *player.Player) int {
	return p.ColorMovesLeft(s.PlayerSvc.Today(), s.PlayerSvc.DailyMoves)
}

func TestPathRanksByMovesOverTheShortest(t *testing.T) {
	s := maze(t)
	a, b := join(s, "a", pt(40, 40)), join(s, "b", pt(34, 34))
	open(t, s, "path")
	target := s.now.targets[0]
	for _, p := range []*player.Player{a, b} {
		reach, _ := s.reach(p.Position())
		if x := s.now.entry(p.ID); x.Par < minTargetMoves || x.Par != reach[target] {
			t.Fatalf("par %d, shortest %d", x.Par, reach[target])
		}
	}
	if !s.Reserved(target) || s.CanXRay(a) {
		t.Fatal("target should be reserved and X-ray blocked")
	}
	// b 는 군더더기 없이, a 는 세 번 더 움직여 먼저 도착한다
	for range s.now.entry("a").Par + 2 {
		slideTo(s, a, pt(41, 41))
	}
	if to := slideTo(s, a, target); to == nil || *to == target {
		t.Fatalf("finisher should leave the target, got %v", to)
	} else {
		move(s, a, *to)
	}
	for range s.now.entry("b").Par - 1 {
		slideTo(s, b, pt(42, 42))
	}
	e := s.now
	slideTo(s, b, target)
	if s.now != nil {
		t.Fatal("should end when everyone has arrived")
	}
	if a.Crystals != pathRewards[1] || b.Crystals != pathRewards[0] {
		t.Fatalf("rewards a=%d b=%d, entries %+v %+v", a.Crystals, b.Crystals, *e.entries[0], *e.entries[1])
	}
}

func TestBetWinnerTakesAsMuchAsStaked(t *testing.T) {
	s := maze(t)
	a, b, c := join(s, "a", pt(40, 40)), join(s, "b", pt(34, 34)), join(s, "c", pt(46, 46))
	open(t, s, "bet")
	if s.now.phase != Betting || len(s.now.targets) != 0 {
		t.Fatalf("got %+v", s.state())
	}
	for p, n := range map[*player.Player]int{a: 5, b: 3} {
		if err := s.Bet(p, n, 0); err != nil {
			t.Fatal(err)
		}
	}
	var ae *apperr.Error
	c.AddColorMoves(s.PlayerSvc.Today(), -9)
	if err := s.Bet(c, 2, 0); !errors.As(err, &ae) || ae.Code != apperr.NotEnoughMoves {
		t.Fatalf("got %v", err)
	}
	s.Tick(s.now.deadline)
	if s.now.phase != Running || moves(s, a) != 5 || moves(s, b) != 7 {
		t.Fatalf("phase %s, a %d, b %d", s.now.phase, moves(s, a), moves(s, b))
	}
	if err := s.Bet(a, 0, 0); err == nil {
		t.Fatal("bet after the race started")
	}
	target := s.now.targets[0]
	if to := slideTo(s, c, target); to == nil || s.now == nil {
		t.Fatal("someone who did not bet cannot win")
	} else {
		move(s, c, *to)
	}
	slideTo(s, b, target)
	if s.now != nil || moves(s, a) != 7 || moves(s, b) != 13 || moves(s, c) != 1 {
		t.Fatalf("a %d, b %d, c %d", moves(s, a), moves(s, b), moves(s, c))
	}
}

func TestWinnings(t *testing.T) {
	for _, c := range []struct{ winMoves, winCrystals, loseMoves, loseCrystals, moves, crystals int }{
		{1, 0, 5, 0, 1, 0},    // 적게 걸면 적게 딴다
		{5, 0, 1, 0, 1, 0},    // 상대가 건 것보다 많이 딸 수는 없다
		{3, 0, 0, 50, 0, 30},  // 다른 것을 걸었으면 1회를 결정 10개로 친다
		{0, 20, 5, 0, 2, 0},   //
		{0, 30, 3, 30, 0, 30}, // 같은 것을 먼저 가져간다
		{2, 30, 5, 10, 4, 10}, // 모자란 만큼만 다른 것으로 채운다
		{5, 50, 5, 50, 5, 50}, //
		{5, 50, 0, 0, 0, 0},   // 걸지 않은 사람은 잃지 않는다
	} {
		m, n := winnings(&Entry{Stake: c.winMoves, CrystalStake: c.winCrystals}, &Entry{Stake: c.loseMoves, CrystalStake: c.loseCrystals})
		if m != c.moves || n != c.crystals {
			t.Errorf("%+v: got %d moves, %d crystals", c, m, n)
		}
	}
}

func TestBetGivesStakesBackWithoutAWinner(t *testing.T) {
	for name, end := range map[string]func(*Service){
		"timeout":  func(s *Service) { s.Tick(s.now.deadline) },
		"shutdown": func(s *Service) { s.Close() },
	} {
		s := maze(t)
		a, b := join(s, "a", pt(40, 40)), join(s, "b", pt(34, 34))
		b.AddCrystals(25)
		open(t, s, "bet")
		_, _ = s.Bet(a, 5, 0), s.Bet(b, 3, 20)
		s.Tick(s.now.deadline)
		end(s)
		if s.now != nil || moves(s, a) != 10 || moves(s, b) != 10 || b.Crystals != 25 {
			t.Fatalf("%s: a %d, b %d, b crystals %d", name, moves(s, a), moves(s, b), b.Crystals)
		}
	}
}

func TestBetCrystalsAlone(t *testing.T) {
	s := maze(t)
	a, b, c := join(s, "a", pt(40, 40)), join(s, "b", pt(34, 34)), join(s, "c", pt(46, 46))
	a.AddCrystals(35)
	b.AddCrystals(50)
	c.AddCrystals(30)
	open(t, s, "bet")
	for _, n := range []int{-10, 15, 60, 40} { // 음수, 단위에 안 맞음, 최대보다 많음, 가진 것보다 많음
		if s.Bet(a, 0, n) == nil {
			t.Fatalf("bet of %d accepted", n)
		}
	}
	_, _, _ = s.Bet(a, 0, 30), s.Bet(b, 0, 50), s.Bet(c, 0, 30)
	c.AddCrystals(-20) // 거는 동안 상점에서 썼다
	s.Tick(s.now.deadline)
	if a.Crystals != 5 || b.Crystals != 0 || c.Crystals != 10 {
		t.Fatalf("a %d, b %d, c %d", a.Crystals, b.Crystals, c.Crystals)
	}
	slideTo(s, a, s.now.targets[0])
	if s.now != nil || a.Crystals != 65 || b.Crystals != 20 || moves(s, a) != 10 {
		t.Fatalf("a %d, b %d, a moves %d", a.Crystals, b.Crystals, moves(s, a))
	}
}

func TestBetCancelledWithOneBettor(t *testing.T) {
	s := maze(t)
	a := join(s, "a", pt(40, 40))
	join(s, "b", pt(34, 34))
	open(t, s, "bet")
	_ = s.Bet(a, 5, 0)
	s.Tick(s.now.deadline)
	if s.now != nil || moves(s, a) != 10 {
		t.Fatalf("event %v, moves %d", s.now, moves(s, a))
	}
}

func TestCoopNeedsEveryPadAtOnce(t *testing.T) {
	s := maze(t)
	a, b := join(s, "a", pt(40, 40)), join(s, "b", pt(34, 34))
	open(t, s, "coop")
	for round := 1; round <= coopRounds; round++ {
		pads := s.now.targets
		if len(pads) != 2 {
			t.Fatalf("round %d: pads %v", round, pads)
		}
		slideTo(s, a, pads[0])
		if s.now.round != round-1 || s.now.held != 1 {
			t.Fatalf("one player solved round %d", round)
		}
		slideTo(s, b, pads[1])
		if a.Crystals != round*coopReward || b.Crystals != round*coopReward {
			t.Fatalf("round %d: %d %d", round, a.Crystals, b.Crystals)
		}
	}
	if s.now != nil {
		t.Fatal("should end after the last round")
	}
}

func TestCoopEndsWhenOnlyOneIsLeft(t *testing.T) {
	s := maze(t)
	join(s, "a", pt(40, 40))
	b := join(s, "b", pt(34, 34))
	open(t, s, "coop")
	b.Disconnect()
	s.Players.Reindex(b, nil)
	s.Tick(time.Now())
	if s.now != nil {
		t.Fatal("nobody can solve it alone")
	}
}

func TestSoloPlayerGetsAKindForOne(t *testing.T) {
	for _, only := range []string{"bet", "coop"} {
		s := maze(t)
		join(s, "a", pt(40, 40))
		open(t, s, only)
		if s.now == nil || s.now.phase != Running || s.now.kind.minPlayers != 1 {
			t.Fatalf("%s: %+v", only, s.now)
		}
	}
}

// 실제로 만들어지는 맵에서도 목표 칸을 거의 언제나 놓을 수 있어야 한다.
func TestTargetsFitGeneratedMaps(t *testing.T) {
	tried, placed := 0, 0
	for seed := int64(1); seed <= 40; seed++ {
		s := newService()
		s.World = world.Generate(seed, 3, 3)
		var spots []world.Point
		for y := 36; y < 45 && len(spots) < 4; y += 2 {
			for x := 36; x < 45 && len(spots) < 4; x += 5 {
				if s.World.TypeAt(pt(x, y)) == world.Empty {
					spots = append(spots, pt(x, y))
				}
			}
		}
		for i, at := range spots {
			join(s, string(rune('a'+i)), at)
		}
		open(t, s, "coop")
		tried++
		if s.now.kind.id == "coop" {
			placed++
		}
	}
	t.Logf("%d / %d", placed, tried)
	if placed*10 < tried*9 {
		t.Fatalf("targets placed in %d of %d maps", placed, tried)
	}
}
