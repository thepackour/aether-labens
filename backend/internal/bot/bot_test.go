package bot

import (
	"fmt"
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/event"
	"github.com/thepackour/aether-labens/backend/internal/movement"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

type fixture struct {
	t   *testing.T
	s   *Service
	now time.Time
	n   int
}

func newFixture(t *testing.T, w *world.World) *fixture {
	t.Helper()
	q := world.NewQueue()
	t.Cleanup(q.Close)
	b := realtime.NewBroadcaster()
	repo := player.NewRepository()
	field := crystal.NewField()
	psvc := &player.Service{Players: repo, World: w, Crystals: field, Queue: q, Broadcaster: b, Location: time.UTC, DailyMoves: 10}
	events := &event.Service{Only: "crystals", PlayerSvc: psvc, World: w, Crystals: field, Players: repo, Queue: q, Broadcaster: b}
	mv := &movement.Service{World: w, Crystals: field, Events: events, Players: repo, PlayerSvc: psvc, Queue: q, Broadcaster: b, ViewRadius: 10, DailyMoves: 10}
	return &fixture{t: t, now: time.Now(), s: &Service{World: w, Players: repo, PlayerSvc: psvc, Movement: mv, Events: events, Queue: q, Broadcaster: b, Max: 3}}
}

func (f *fixture) run(fn func()) {
	f.t.Helper()
	if err := f.s.Queue.Run(func() error { fn(); return nil }); err != nil {
		f.t.Fatal(err)
	}
}

// pass 는 d 만큼 시간을 흘려보낸다. each 는 틱마다 부른다.
func (f *fixture) pass(d time.Duration, each func()) {
	f.t.Helper()
	for end := f.now.Add(d); f.now.Before(end); {
		// 명령 하나가 큐의 제한 시간을 넘기지 않게 1분씩 나눈다
		f.run(func() {
			for part := f.now.Add(time.Minute); f.now.Before(end) && f.now.Before(part); {
				f.now = f.now.Add(tickInterval)
				f.s.Tick(f.now)
				if each != nil {
					each()
				}
			}
		})
	}
}

func (f *fixture) person(at world.Point) *player.Player {
	f.t.Helper()
	f.n++
	p := player.New(fmt.Sprint("p", f.n), fmt.Sprint("t", f.n), "사람", 0, at)
	f.s.Players.Save(p)
	if err := f.s.PlayerSvc.Connect(p); err != nil {
		f.t.Fatal(err)
	}
	return p
}

func (f *fixture) bots() []*player.Player {
	var out []*player.Player
	for _, p := range f.s.Players.Online() {
		if p.Bot {
			out = append(out, p)
		}
	}
	return out
}

func gameMap() *world.World { return world.Generate(20261216, 3, 3) }

func count(w *world.World, t world.CellType) (n, value int) {
	for _, c := range w.Chunks() {
		for _, b := range c.Bytes() {
			if cell := world.Cell(b); cell.Type() == t {
				n++
				value += cell.Value()
			}
		}
	}
	return n, value
}

func TestRoams(t *testing.T) {
	f := newFixture(t, gameMap())
	if err := f.s.Movement.EnsureGoals(); err != nil {
		t.Fatal(err)
	}
	for x := 1; x < 90; x += 2 {
		if pt := (world.Point{X: x, Y: 40}); f.s.World.TypeAt(pt) == world.Empty {
			f.s.PlayerSvc.Crystals.Add(pt)
		}
	}
	crystals := f.s.PlayerSvc.Crystals.Len()
	cracked, durability := count(f.s.World, world.Cracked)
	blocks, _ := count(f.s.World, world.Color)

	visited := map[string]map[world.Point]bool{}
	f.pass(time.Hour, func() {
		for _, p := range f.bots() {
			if visited[p.ID] == nil {
				visited[p.ID] = map[world.Point]bool{}
			}
			visited[p.ID][p.Position()] = true
		}
	})
	if len(visited) != 3 {
		t.Fatalf("AI %d명, want 3", len(visited))
	}
	for id, cells := range visited {
		if len(cells) < 100 {
			t.Errorf("%s 는 한 시간 동안 %d칸에만 멈췄다", id, len(cells))
		}
	}
	picked := 0
	for _, b := range f.s.bots {
		picked += b.crystals
		if b.crystals > crystalsPerDay {
			t.Errorf("%s 가 재화를 %d개 주웠다", b.p.Name, b.crystals)
		}
	}
	if n := f.s.PlayerSvc.Crystals.Len(); picked == 0 || n != crystals-picked {
		t.Errorf("재화 %d → %d, 주운 것 %d", crystals, n, picked)
	}
	if n, d := count(f.s.World, world.Cracked); n != cracked || d != durability {
		t.Errorf("금 간 블록 %d(%d) → %d(%d)", cracked, durability, n, d)
	}
	if n, _ := count(f.s.World, world.Color); n != blocks {
		t.Errorf("색상 블록 %d → %d", blocks, n)
	}
	pushes := 0
	for _, p := range f.bots() {
		used := 10 - p.ColorMovesLeft(f.s.PlayerSvc.Today(), 10)
		pushes += used
		if used > 10 || p.Score() != 0 || p.Crystals != 0 || len(p.Achievements().Unlocked) != 0 {
			t.Errorf("%s: 블록 %d, 점수 %d, 재화 %d, 업적 %v", p.Name, used, p.Score(), p.Crystals, p.Achievements().Unlocked)
		}
	}
	if pushes == 0 {
		t.Error("색상 블록을 한 번도 넣지 않았다")
	}
	if n := len(f.s.Players.All()); n != 0 {
		t.Errorf("AI 가 저장할 플레이어에 들어갔다: %d", n)
	}
	t.Logf("재화 %d개, 블록 %d번, 멈춘 칸 %d·%d·%d", picked, pushes, len(visited[f.s.bots[0].p.ID]), len(visited[f.s.bots[1].p.ID]), len(visited[f.s.bots[2].p.ID]))
}

func TestHeadcountFollowsPeople(t *testing.T) {
	f := newFixture(t, gameMap())
	want := func(n int) {
		t.Helper()
		f.pass(3*headcountInterval, nil)
		if got := len(f.bots()); got != n {
			t.Fatalf("사람 %d명일 때 AI %d명, want %d", f.n, got, n)
		}
	}
	add := func(n int) {
		for f.n < n {
			at, _ := f.s.PlayerSvc.FreeCell(func(world.Point) bool { return true })
			f.person(at)
		}
	}
	want(3)
	add(3)
	want(2)
	add(6)
	want(1)
	add(10)
	want(0)
	f.run(func() {
		for _, p := range f.s.Players.People() {
			f.s.PlayerSvc.Leave(p)
		}
	})
	want(3)
}

// 한 번 밀면 들어가는 블록도 사람이 가까이 있거나 빛나고 있으면 두고, 아니면 넣는다.
func TestYieldsBlocks(t *testing.T) {
	block, goal := world.Point{X: 40, Y: 40}, world.Point{X: 45, Y: 40}
	setup := func() (*fixture, *player.Player) {
		w := world.New(3, 3)
		w.Set(block, world.NewCell(world.Color, 2))
		w.Set(goal, world.NewCell(world.Goal, 2))
		f := newFixture(t, w)
		me := player.NewBot("AI", 0, 1)
		f.run(func() { f.s.PlayerSvc.Join(me, world.Point{X: 38, Y: 44}) })
		return f, me
	}
	find := func(f *fixture, me *player.Player) (a push, ok bool) {
		f.run(func() { a, ok = f.s.findPush(me, f.s.positions()) })
		return a, ok
	}

	f, me := setup()
	a, ok := find(f, me)
	if !ok || a.block != block {
		t.Fatalf("넣을 블록을 찾지 못했다: %+v %v", a, ok)
	}
	f.run(func() { ok = f.s.Movement.PushBot(me, a.block, a.d) })
	if !ok || f.s.World.TypeAt(block) == world.Color && f.s.World.TypeAt(goal) == world.Goal {
		t.Fatal("블록을 넣지 못했다")
	}

	f, me = setup()
	f.person(world.Point{X: goal.X + yieldDistance, Y: 40})
	if _, ok := find(f, me); ok {
		t.Error("사람이 가까이 있는 블록을 넣으려 한다")
	}

	f, me = setup()
	far := f.person(world.Point{X: 80, Y: 80})
	if _, ok := find(f, me); !ok {
		t.Error("사람이 멀리 있는데도 양보한다")
	}
	f.run(func() { far.AddGlow(block) })
	if _, ok := find(f, me); ok {
		t.Error("자외선으로 빛나는 블록을 넣으려 한다")
	}
}

// 사람을 모으기 시작하면 안에 있던 AI 는 스스로 빠르게 나가고, 그 뒤로는 아무도 구역에 들어가지 않는다.
func TestStaysOutOfEvents(t *testing.T) {
	f := newFixture(t, gameMap())
	f.pass(time.Second, nil)
	center := f.bots()[0].Position()
	at, _ := f.s.PlayerSvc.FreeCell(func(pt world.Point) bool { return distance(pt, center) <= 5 })
	f.person(at)
	f.run(func() {
		if err := f.s.Events.Open(center, nil); err != nil {
			t.Error(err)
		}
	})
	opened, left := f.now, map[string]time.Duration{}
	inZone := func() {
		f.s.Events.Tick(f.now)
		for _, p := range f.bots() {
			_, out := left[p.ID]
			switch in := f.s.Events.InZone(p.Position()); {
			case in && out:
				t.Errorf("%s 가 구역에 다시 들어갔다", p.Name)
			case !in && !out:
				left[p.ID] = f.now.Sub(opened)
			}
		}
	}
	f.pass(event.GatherTime-5*time.Second, inZone)
	if len(left) != 3 {
		t.Errorf("모으는 동안 다 나가지 못했다: %v", left)
	}
	t.Logf("빠져나가는 데 %v", left[f.bots()[0].ID])
	f.pass(35*time.Second, inZone)
	st, _, _ := f.s.Events.Current()
	if st == nil || st.Phase != event.Running || len(st.Players) != 1 {
		t.Fatalf("이벤트 %+v", st)
	}
}

// 모으는 동안 고른 목적지는 구역에 더 가깝지 않다.
func TestPlansAwayFromGathering(t *testing.T) {
	f := newFixture(t, gameMap())
	f.pass(time.Second, nil)
	f.run(func() {
		if err := f.s.Events.Open(world.Point{X: 48, Y: 48}, nil); err != nil {
			t.Error(err)
		}
		for range 300 {
			at, _ := f.s.PlayerSvc.FreeCell(f.s.allowed)
			p := f.s.bots[0].p
			f.s.PlayerSvc.Relocate(p, at, nil)
			from := at
			for _, st := range f.s.plan(p, nil) {
				if f.s.crossesZone(from, st.to, st.d) {
					t.Errorf("%v 에서 구역을 지나간다", from)
				}
				from = st.to
			}
			if f.s.Events.ZoneDistance(from) < f.s.Events.ZoneDistance(at) {
				t.Errorf("%v → %v 는 구역 쪽이다", at, from)
			}
		}
	})
}

// AI 만 있을 때는 이벤트가 저절로 열리지 않는다.
func TestEventsIgnoreBots(t *testing.T) {
	f := newFixture(t, gameMap())
	f.pass(event.AutoInterval+time.Minute, func() { f.s.Events.Tick(f.now) })
	if st, _, _ := f.s.Events.Current(); st != nil {
		t.Fatalf("이벤트가 열렸다: %+v", st)
	}
}

func TestMovesOutWhenStuck(t *testing.T) {
	w := gameMap()
	f := newFixture(t, w)
	f.s.Max = 1
	f.pass(time.Second, nil)
	p := f.bots()[0]
	var at world.Point
	f.run(func() {
		at = p.Position()
		for _, d := range movement.Directions {
			if pt := at.Offset(d.DX, d.DY); w.InBounds(pt) {
				w.Set(pt, world.NewCell(world.Wall, 0))
			}
		}
	})
	to := at
	f.pass(stuckTime+15*time.Second, func() {
		if to == at {
			to = p.Position()
		}
	})
	if to == at {
		t.Fatal("갇힌 채로 있다")
	}
	if distance(at, to) > f.s.Movement.ViewRadius+1 {
		t.Errorf("X선으로 갈 수 있는 화면 밖으로 옮겨졌다: %v → %v", at, to)
	}
}
