// Package bot 은 맵을 돌아다니는 AI 플레이어를 맡는다.
//
// 접속한 사람이 적을 때도 맵이 살아 있어 보이게 하는 것이 목적이라, 일부러 어설프게 움직이고 사람에게 양보한다.
// 점수·업적·상점·이벤트에는 끼지 않고, 상태는 메모리에만 있다.
package bot

import (
	"log/slog"
	"math/rand/v2"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/event"
	"github.com/thepackour/aether-labens/backend/internal/movement"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	tickInterval = 250 * time.Millisecond
	// headcountInterval 마다 사람 수를 보고 AI 를 하나씩 늘리거나 줄인다.
	headcountInterval = 30 * time.Second
	// stuckTime 이 지나도 좁은 곳에서 나갈 수 없으면 순간이동한다.
	stuckTime = 15 * time.Second

	// mistakeRate 는 목적지로 가지 않고 엉뚱한 방향으로 갈 확률이다.
	mistakeRate = 0.2
	// roamDistance 안에서 목적지를 고른다(칸).
	roamDistance = 25
	// closeToPeople 안에 사람이 있으면 길을 막지 않게 쉬지 않는다.
	closeToPeople = 4
	// yieldDistance 안에 사람이 있는 블록과 색 칸은 사람에게 양보한다.
	yieldDistance = 12
	// crystalsPerDay 는 AI 하나가 하루에 주울 수 있는 재화다. 매일 맵에 뿌리는 양은 한정되어 있어 대부분 사람 몫으로 남긴다.
	crystalsPerDay = 10
)

// span 은 무작위로 고를 시간의 범위다.
type span struct{ min, max time.Duration }

func (s span) pick() time.Duration { return s.min + rand.N(s.max-s.min) }

var (
	thinkTime = span{1500 * time.Millisecond, 4 * time.Second}       // 한 번 움직이고 다음까지
	restTime  = span{6 * time.Second, 15 * time.Second}              // 목적지에 도착한 뒤
	fleeTime  = span{250 * time.Millisecond, 500 * time.Millisecond} // 이벤트 구역에서 빠져나갈 때
	aimTime   = span{1200 * time.Millisecond, 2500 * time.Millisecond}
	pushEvery = span{3 * time.Minute, 6 * time.Minute} // 색상 블록을 넣는 간격
)

// cast 는 나타나는 순서대로의 AI 다. 이름만 봐도 AI 인 것을 알 수 있어야 한다.
var cast = []struct {
	name           string
	color, element int
}{
	{"뮤온 (AI)", 1, 1},
	{"글루온 (AI)", 3, 2},
	{"타우온 (AI)", 4, 3},
}

// countFor 는 접속한 사람 수에 맞는 AI 수다.
func countFor(people int) int {
	switch {
	case people <= 2:
		return 3
	case people <= 5:
		return 2
	case people <= 9:
		return 1
	default:
		return 0
	}
}

type Service struct {
	World       *world.World
	Players     *player.Repository
	PlayerSvc   *player.Service
	Movement    *movement.Service
	Events      *event.Service
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster
	// Max 는 동시에 두는 AI 의 최대 수다.
	Max int

	bots          []*bot // cast 순서. 앞에서부터 active 개만 맵에 있다
	active        int
	nextHeadcount time.Time
	gathering     bool // 지난 틱에 이벤트가 사람을 모으는 중이었는지
}

type bot struct {
	p        *player.Player
	path     []step
	aim      *push // 밀려고 겨누고 있는 블록
	nextAt   time.Time
	nextPush time.Time
	stuckAt  time.Time // 좁은 곳에 갇힌 것을 알게 된 때. 갇히지 않았으면 0

	crystalDay string // crystals 를 센 날짜(게임 시간대 기준)
	crystals   int
}

type step struct {
	d  movement.Direction
	to world.Point
}

type push struct {
	block world.Point
	d     movement.Direction
}

// Run 은 stop 이 닫힐 때까지 AI 를 움직인다.
func (s *Service) Run(stop <-chan struct{}) {
	ticker := time.NewTicker(tickInterval)
	defer ticker.Stop()
	for {
		select {
		case now := <-ticker.C:
			// 게임이나 시작 화면을 보는 사람이 없으면 쉰다
			if s.Broadcaster.SubscriberCount() == 0 {
				continue
			}
			if err := s.Queue.Run(func() error { s.Tick(now); return nil }); err != nil {
				slog.Error("AI 플레이어를 움직이지 못했습니다", "err", err)
			}
		case <-stop:
			return
		}
	}
}

// Tick 은 now 가 되었을 때 할 일을 한다. 큐 안에서 부른다.
func (s *Service) Tick(now time.Time) {
	people := s.positions()
	s.headcount(now, len(people))
	s.watchEvent(now)
	for _, b := range s.bots[:s.active] {
		if !now.Before(b.nextAt) {
			s.act(b, now, people)
		}
	}
}

// watchEvent 는 이벤트가 사람을 모으기 시작하면 모두 가던 길을 버리고, 구역 안에 있던 AI 는 쉬다가도 바로 움직이게 한다.
func (s *Service) watchEvent(now time.Time) {
	gathering := s.Events.Gathering()
	if gathering && !s.gathering {
		for _, b := range s.bots[:s.active] {
			b.path = nil
			if s.Events.InZone(b.p.Position()) {
				b.nextAt = now.Add(fleeTime.pick())
			}
		}
	}
	s.gathering = gathering
}

func (s *Service) positions() []world.Point {
	var out []world.Point
	for _, p := range s.Players.People() {
		out = append(out, p.Position())
	}
	return out
}

func (s *Service) headcount(now time.Time, people int) {
	if now.Before(s.nextHeadcount) {
		return
	}
	first := s.nextHeadcount.IsZero()
	s.nextHeadcount = now.Add(headcountInterval)
	want := min(s.Max, len(cast), countFor(people))
	for s.active < want {
		if !s.join(now) || !first {
			return
		}
	}
	if s.active > want {
		s.active--
		s.PlayerSvc.Leave(s.bots[s.active].p)
	}
}

func (s *Service) join(now time.Time) bool {
	if s.active == len(s.bots) {
		c := cast[s.active]
		s.bots = append(s.bots, &bot{p: player.NewBot(c.name, c.color, c.element)})
	}
	// 나갔다 돌아와도 같은 플레이어라 하루 블록 이동 횟수와 주운 재화 수가 이어진다
	b := s.bots[s.active]
	at, ok := s.spot(b.p)
	if !ok {
		return false
	}
	*b = bot{p: b.p, nextAt: now.Add(thinkTime.pick()), nextPush: now.Add(rand.N(pushEvery.max)),
		crystalDay: b.crystalDay, crystals: b.crystals}
	s.active++
	s.PlayerSvc.Join(b.p, at)
	return true
}

// allowed 는 AI 가 멈춰도 되는 칸인지다. 이벤트 구역은 모집할 때부터 피한다.
func (s *Service) allowed(pt world.Point) bool { return !s.Events.InZone(pt) }

func (s *Service) act(b *bot, now time.Time, people []world.Point) {
	b.nextAt = now.Add(thinkTime.pick())

	if s.Events.InZone(b.p.Position()) {
		b.aim, b.path = nil, nil
		if d, ok := s.wayOut(b.p); ok {
			s.move(b, d)
			b.nextAt = now.Add(fleeTime.pick())
		}
		return
	}

	if a := b.aim; a != nil {
		b.aim = nil
		// 겨누는 사이에 사람이 다가왔을 수 있다
		if s.mine(*a, people) && s.Movement.PushBot(b.p, a.block, a.d) {
			b.nextPush = now.Add(pushEvery.pick())
		}
		return
	}
	if !now.Before(b.nextPush) {
		if a, ok := s.findPush(b.p, people); ok {
			b.aim = &a
			b.nextAt = now.Add(aimTime.pick())
			return
		}
	}

	if len(b.path) == 0 && s.escape(b, now) {
		return
	}
	if len(b.path) == 0 {
		b.path = s.plan(b.p, people)
	}
	if len(b.path) == 0 || rand.Float64() < mistakeRate {
		if options := s.options(b.p); len(options) > 0 {
			b.path = nil
			s.move(b, options[rand.IntN(len(options))])
			return
		}
	}
	if len(b.path) == 0 {
		return // 갈 곳이 없으면 기다린다
	}
	next := b.path[0]
	b.path = b.path[1:]
	if s.move(b, next.d) != next.to {
		b.path = nil // 그사이 맵이 바뀌었다. 다음에 다시 찾는다
		return
	}
	if len(b.path) == 0 && nearest(b.p.Position(), people) > closeToPeople {
		b.nextAt = now.Add(restTime.pick())
	}
}

func (s *Service) move(b *bot, d movement.Direction) world.Point {
	if today := s.PlayerSvc.Today().Format(time.DateOnly); b.crystalDay != today {
		b.crystalDay, b.crystals = today, 0
	}
	to, n := s.Movement.MoveBot(b.p, d, crystalsPerDay-b.crystals)
	b.crystals += n
	return to
}

// escape 는 좁은 곳에 갇힌 AI 가 잠시 뒤 X선을 쓴 것처럼 화면 안의 다른 칸으로 순간이동하게 하고, 옮겼는지 돌려준다.
// 옆에 선 사람 때문에 잠깐 막힌 것일 수 있어 조금 기다린다.
func (s *Service) escape(b *bot, now time.Time) bool {
	if !s.cramped(b.p, b.p.Position()) {
		b.stuckAt = time.Time{}
		return false
	}
	if b.stuckAt.IsZero() {
		b.stuckAt = now
	}
	if now.Sub(b.stuckAt) < stuckTime {
		return false
	}
	to, ok := s.PlayerSvc.FreeCell(func(pt world.Point) bool {
		return b.p.OnScreen(pt, s.Movement.ViewRadius, 1) && s.allowed(pt) && !s.cramped(b.p, pt)
	})
	if !ok {
		to, ok = s.spot(b.p) // 화면 안에는 나갈 곳이 없다
	}
	if ok {
		s.PlayerSvc.Relocate(b.p, to, []world.Point{})
		b.stuckAt = time.Time{}
	}
	return ok
}

// spot 은 AI 가 나타날 빈칸이다. 갇힐 만한 곳은 피한다.
func (s *Service) spot(p *player.Player) (world.Point, bool) {
	return s.PlayerSvc.FreeCell(func(pt world.Point) bool { return s.allowed(pt) && !s.cramped(p, pt) })
}
