package movement

import (
	"errors"
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/event"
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
	events := &event.Service{Only: "crystals", PlayerSvc: psvc, World: w, Crystals: field, Players: repo, Queue: q, Broadcaster: b}
	svc := &Service{World: w, Crystals: field, Events: events, Players: repo, PlayerSvc: psvc, Queue: q, Broadcaster: b, ViewRadius: 10, DailyMoves: 2}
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
	if r.To != pt(44, 40) || len(r.Collected) != 1 || r.Collected[0] != pt(42, 40) || f.me.Crystals != 1 {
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

func TestTryingToMoveWhileWalledInUnlocksSchrodinger(t *testing.T) {
	f := newFixture(t)
	f.w.Set(pt(41, 40), world.NewCell(world.Wall, 0))
	f.w.Set(pt(39, 40), world.NewCell(world.Color, 0))
	f.w.Set(pt(40, 41), world.NewCell(world.Cracked, 3))
	other := player.New("p2", player.HashToken("u"), "other", 1, pt(40, 39))
	f.repo.Save(other)
	_ = f.psvc.Connect(other)
	if r, _ := f.svc.MovePlayer(f.me, right); len(r.Me.NewAchievements) != 0 {
		t.Fatalf("플레이어가 막은 것은 갇힌 것이 아니다: %v", r.Me.NewAchievements)
	}
	f.w.Set(pt(40, 39), world.NewCell(world.Wall, 0))
	if r, _ := f.svc.MovePlayer(f.me, right); len(r.Me.NewAchievements) != 1 || r.Me.NewAchievements[0] != player.Schrodinger {
		t.Fatalf("got %v", r.Me.NewAchievements)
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
	// 붙어 있는 채로 밀면 깨지지 않는다
	if r, _ := f.svc.MovePlayer(f.me, right); r.To != pt(42, 40) || len(r.ChangedCells) != 0 || f.w.Get(pt(43, 40)).Value() != 1 {
		t.Fatalf("got %+v", r)
	}
	// 떨어졌다가 다시 부딪히면 깨진다
	f.w.Set(pt(39, 40), world.NewCell(world.Wall, 0))
	f.svc.MovePlayer(f.me, left)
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

func TestBlockRangeFollowsScreenShape(t *testing.T) {
	const portrait, landscape = 0.5, 2.0
	for _, c := range []struct {
		name   string
		block  world.Point
		aspect float64
		ok     bool
	}{
		{"세로 화면의 아래쪽 끝", pt(40, 61), portrait, true},
		{"세로 화면의 위쪽 끝", pt(40, 19), portrait, true},
		{"세로 화면의 아래쪽 밖", pt(40, 62), portrait, false},
		{"세로 화면의 옆쪽 밖", pt(51, 40), portrait, false},
		{"가로 화면의 오른쪽 끝", pt(61, 40), landscape, true},
		{"가로 화면의 아래쪽 밖", pt(40, 51), landscape, false},
		{"비율을 모르는 화면", pt(40, 51), 0, false},
		{"비율은 2.5배까지만", pt(40, 67), 0.01, false},
	} {
		f := newFixture(t)
		f.w.Set(c.block, world.NewCell(world.Color, 3))
		_, err := f.svc.MoveBlockOnScreen(f.me, c.block, right, c.aspect)
		if want := map[bool]string{true: "", false: "BLOCK_OUT_OF_VIEW"}[c.ok]; code(err) != want {
			t.Errorf("%s: got %v", c.name, err)
		}
	}
}

func TestColorBlockCracksOnlyWhenItMoves(t *testing.T) {
	f := newFixture(t)
	f.w.Set(pt(42, 42), world.NewCell(world.Color, 3))
	f.w.Set(pt(45, 42), world.NewCell(world.Cracked, 2))
	if r, _ := f.svc.MoveBlock(f.me, pt(42, 42), right); r.To != pt(44, 42) || f.w.Get(pt(45, 42)).Value() != 1 || r.Me.ColorMovesLeft != 1 {
		t.Fatalf("got %+v", r)
	}
	// 붙어 있는 채로 밀면 깨지지 않고 횟수도 쓰지 않는다
	if r, _ := f.svc.MoveBlock(f.me, pt(44, 42), right); len(r.ChangedCells) != 0 || f.w.Get(pt(45, 42)).Value() != 1 || r.Me.ColorMovesLeft != 1 {
		t.Fatalf("got %+v", r)
	}
}

func countCells(w *world.World, want world.Cell) int {
	n := 0
	for _, c := range w.Chunks() {
		for _, b := range c.Bytes() {
			if world.Cell(b) == want {
				n++
			}
		}
	}
	return n
}

func TestBlockIntoSameColorGoalYieldsCrystals(t *testing.T) {
	f := newFixture(t)
	block, goal := world.NewCell(world.Color, 3), world.NewCell(world.Goal, 3)
	f.w.Set(pt(42, 42), block)
	f.w.Set(pt(42, 45), goal)
	r, err := f.svc.MoveBlock(f.me, pt(42, 42), down)
	if err != nil {
		t.Fatal(err)
	}
	// 클러스터에서 나온 재화에 첫 업적 "시작"의 보상 5개가 더해진다. 다른 업적의 수집 개수에는 세지 않는다
	if r.To != pt(42, 45) || r.Yield < MinYield || r.Yield > MaxYield || r.Me.Crystals != r.Yield+5 || f.me.Achievements().Earned != r.Yield+5 || f.me.Achievements().Collected != 0 || r.Me.ColorMovesLeft != 1 {
		t.Fatalf("got %+v", r)
	}
	// 둘 다 사라지고 같은 색으로 다른 곳에 하나씩 새로 생긴다
	if f.w.TypeAt(pt(42, 42)) != world.Empty || f.w.TypeAt(pt(42, 45)) != world.Empty || len(r.ChangedCells) != 4 {
		t.Fatalf("got %+v", r.ChangedCells)
	}
	if countCells(f.w, block) != 1 || countCells(f.w, goal) != 1 {
		t.Fatal("같은 색 블록과 칸이 하나씩 있어야 합니다")
	}
}

func TestBlockPassesOtherColorGoal(t *testing.T) {
	f := newFixture(t)
	f.w.Set(pt(42, 42), world.NewCell(world.Color, 3))
	f.w.Set(pt(42, 44), world.NewCell(world.Goal, 2))
	f.w.Set(pt(42, 46), world.NewCell(world.Goal, 3))
	r, err := f.svc.MoveBlock(f.me, pt(42, 42), down)
	if err != nil {
		t.Fatal(err)
	}
	if r.To != pt(42, 46) || r.Yield == 0 || f.w.Get(pt(42, 44)) != world.NewCell(world.Goal, 2) {
		t.Fatalf("got %+v", r)
	}
}

func TestBlockRestsOnOtherColorGoalAndLeavesItBehind(t *testing.T) {
	f := newFixture(t)
	goal := world.NewCell(world.Goal, 2)
	f.w.Set(pt(42, 42), world.NewCell(world.Color, 3))
	f.w.Set(pt(42, 45), goal)
	f.w.Set(pt(42, 46), world.NewCell(world.Wall, 0))
	f.w.Set(pt(45, 45), world.NewCell(world.Goal, 3))
	r, err := f.svc.MoveBlock(f.me, pt(42, 42), down)
	if err != nil {
		t.Fatal(err)
	}
	on := f.w.Get(pt(42, 45))
	if r.To != pt(42, 45) || r.Yield != 0 || on.Type() != world.Color || on.Value() != 3 || on.WithoutBlock() != goal {
		t.Fatalf("got %+v, cell %#x", r, on)
	}
	// 떠나면 밑에 있던 색 칸이 다시 드러난다. 색 칸에 들어가며 떠나도 마찬가지다
	r, err = f.svc.MoveBlock(f.me, pt(42, 45), right)
	if err != nil {
		t.Fatal(err)
	}
	if r.Yield == 0 || f.w.Get(pt(42, 45)) != goal {
		t.Fatalf("got %+v, cell %#x", r, f.w.Get(pt(42, 45)))
	}
}

func TestPlayerPassesAndRestsOnGoal(t *testing.T) {
	f := newFixture(t)
	f.w.Set(pt(42, 40), world.NewCell(world.Goal, 0))
	f.w.Set(pt(44, 40), world.NewCell(world.Goal, 1))
	f.w.Set(pt(45, 40), world.NewCell(world.Wall, 0))
	if r, _ := f.svc.MovePlayer(f.me, right); r.To != pt(44, 40) {
		t.Fatalf("got %+v", r)
	}
	// 색 칸 위에서 나갔다 들어와도 그 자리에 그대로 있다
	f.psvc.Disconnect(f.me)
	for deadline := time.Now().Add(time.Second); ; time.Sleep(time.Millisecond) {
		if _, online := f.repo.OnlineAt(pt(44, 40)); !online {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("접속이 끊기지 않았습니다")
		}
	}
	if err := f.psvc.Connect(f.me); err != nil {
		t.Fatal(err)
	}
	if f.me.Position() != pt(44, 40) {
		t.Fatalf("got %+v", f.me.Position())
	}
}

func TestEnsureGoalsFillsEveryColorOnce(t *testing.T) {
	f := newFixture(t)
	count := func() (total, least int) {
		least = 1 << 30
		for c := range world.ColorCount {
			n := countCells(f.w, world.NewCell(world.Goal, c))
			total += n
			least = min(least, n)
		}
		return
	}
	if err := f.svc.EnsureGoals(); err != nil {
		t.Fatal(err)
	}
	total, least := count()
	if total != 96*96/cellsPerGoal || least < total/world.ColorCount {
		t.Fatalf("total %d least %d", total, least)
	}
	_ = f.svc.EnsureGoals()
	if again, _ := count(); again != total {
		t.Fatalf("다시 불러도 늘지 않아야 합니다: %d -> %d", total, again)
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

func TestFiftyCellSlideUnlocksContraction(t *testing.T) {
	f := newFixture(t)
	f.w.Set(pt(90, 40), world.NewCell(world.Wall, 0))
	r, _ := f.svc.MovePlayer(f.me, right) // 40 → 89, 49칸
	if r.To != pt(89, 40) || len(r.Me.NewAchievements) != 0 {
		t.Fatalf("got %+v", r)
	}
	f.w.Set(pt(38, 40), world.NewCell(world.Wall, 0))
	r, _ = f.svc.MovePlayer(f.me, left) // 89 → 39, 50칸
	if r.To != pt(39, 40) || len(r.Me.NewAchievements) != 1 || r.Me.NewAchievements[0] != player.Contraction {
		t.Fatalf("got %+v", r)
	}
}

func TestEventZoneHoldsParticipantsUntilItEnds(t *testing.T) {
	f := newFixture(t)
	outsider := player.New("p2", player.HashToken("t2"), "out", 0, pt(10, 41))
	f.repo.Save(outsider)
	if err := f.psvc.Connect(outsider); err != nil {
		t.Fatal(err)
	}
	f.w.Set(pt(49, 40), world.NewCell(world.Cracked, 3)) // 구역 바로 밖
	f.w.Set(pt(60, 41), world.NewCell(world.Wall, 0))
	if err := f.svc.Events.Open(f.me.Position(), nil); err != nil { // 구역은 (32,32)~(48,48)
		t.Fatal(err)
	}
	start := time.Now().Add(event.GatherTime)
	f.svc.Events.Tick(start)

	r, err := f.svc.MovePlayer(f.me, right)
	if err != nil || r.To != pt(48, 40) || len(r.ChangedCells) != 0 {
		t.Fatalf("got %+v %v", r, err)
	}
	if r, _ := f.svc.MovePlayer(outsider, right); r.To != pt(31, 41) {
		t.Fatalf("outsider stopped at %v", r.To)
	}
	f.w.Set(pt(38, 35), world.NewCell(world.Color, 1))
	if _, err := f.svc.MoveBlock(outsider, pt(38, 35), right); code(err) != "EVENT_BLOCK" {
		t.Fatalf("outsider moved a block: %v", err)
	}
	f.w.Set(pt(48, 37), world.NewCell(world.Color, 1))
	if r, err := f.svc.MoveBlock(f.me, pt(48, 37), right); err != nil || r.To != pt(48, 37) {
		t.Fatalf("block left the zone: %+v %v", r, err)
	}
	f.svc.Events.Tick(start.Add(time.Hour))
	if r, _ := f.svc.MovePlayer(f.me, down); r.To.Y <= 48 {
		t.Fatalf("still held at %v", r.To)
	}
}
