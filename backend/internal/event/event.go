// Package event 는 맵의 한 구역에서 열리는 이벤트를 맡는다.
//
// 이벤트가 열리면 GatherTime 동안 사람을 모으고, 그때 구역 안에 있던 사람들끼리만 이벤트를 진행한다.
// 맵 전체에서 한 번에 하나만 열린다. 상태는 메모리에만 두어, 서버를 다시 켜면 사라진다.
package event

import (
	"log/slog"
	"math/rand/v2"
	"slices"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	// GatherTime 은 구역으로 모일 시간이다.
	GatherTime = time.Minute
	// ZoneSize 는 정사각형 구역의 한 변(칸)이다. 기본 카메라(21칸)에 한눈에 들어온다.
	ZoneSize = 17
	// MinPlayers 보다 적게 모이면 이벤트를 취소한다.
	MinPlayers = 1

	// AutoInterval 마다(매시 정각과 30분) 접속한 사람이 있으면 무작위 위치에서 저절로 열린다.
	AutoInterval = 30 * time.Minute

	tickInterval = 250 * time.Millisecond
)

type Phase string

const (
	Gathering Phase = "gathering"
	Betting   Phase = "betting" // 참가자가 정해진 뒤, 시작하기 전에 횟수를 거는 시간
	Running   Phase = "running"
	Ended     Phase = "ended"
	Cancelled Phase = "cancelled"
)

// kind 는 이벤트 한 종류다. 새 종류는 kinds 에 더하면 랜덤으로 뽑힌다. 필요 없는 함수는 비워 둔다.
type kind struct {
	id         string // 프론트의 game/zoneEvent.ts 와 맞춘다
	minPlayers int
	duration   time.Duration
	// start 는 목표나 결정을 놓는다. 이 구역에서는 할 수 없으면 false 를 돌려준다.
	start func(*Service) bool
	// moved 는 p 가 한 번 움직인 뒤에 부른다. p 를 다른 칸으로 옮겨야 하면 그 칸을 돌려준다.
	moved func(*Service, *player.Player) *world.Point
	tick  func(*Service)
	// finish 는 끝날 때 보상을 준다.
	finish func(*Service)
	// less 는 순위를 정한다. 비워 두면 참가한 순서다.
	less func(a, b Entry) int
	// xray 는 진행하는 동안 참가자가 X선으로 순간이동할 수 있는지다.
	xray bool
}

var kinds []kind

func init() {
	// 함수들이 kinds 를 다시 쓰는 순환을 피하려고 init 에서 채운다
	kinds = []kind{
		{id: "crystals", minPlayers: 1, duration: crystalTime, start: (*Service).startCrystals, finish: (*Service).finishCrystals, less: moreCrystals, xray: true},
		{id: "path", minPlayers: 1, duration: pathTime, start: (*Service).startPath, moved: (*Service).movedPath, finish: (*Service).finishPath, less: betterPath},
		{id: "bet", minPlayers: 2, duration: raceTime, start: (*Service).startBet, moved: (*Service).movedBet, finish: (*Service).finishBet, less: betterBet},
		{id: "coop", minPlayers: 2, duration: coopTime, start: (*Service).startCoop, moved: (*Service).movedCoop, tick: (*Service).tickCoop},
	}
}

// Entry 는 참가자 한 명의 성적이다.
type Entry struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Count        int    `json:"count"`        // 주운 결정 수나 이동 수
	Par          int    `json:"par"`          // 최적 경로: 시작한 자리에서의 최단 이동 수
	Done         bool   `json:"done"`         // 목표 칸에 멈췄는지
	Stake        int    `json:"stake"`        // 베팅: 건 블록 이동 횟수
	CrystalStake int    `json:"crystalStake"` // 베팅: 건 에테르 결정
	Reward       int    `json:"reward"`       // 받은 에테르 결정. 베팅에서 잃었으면 음수
	MoveReward   int    `json:"moveReward"`   // 베팅: 따거나(양수) 잃은(음수) 블록 이동 횟수

	order int // 목표 칸에 멈춘 순서
}

// State 는 모두에게 보내는 이벤트의 모습이다.
type State struct {
	ID    int64  `json:"id"`
	Kind  string `json:"kind"`
	Phase Phase  `json:"phase"`
	X     int    `json:"x"` // 구역의 왼쪽 위 칸
	Y     int    `json:"y"`
	Size  int    `json:"size"`
	// LeftMs 는 지금 단계가 끝날 때까지 남은 시간, TotalMs 는 그 단계의 전체 시간이다.
	LeftMs   int64         `json:"leftMs"`
	TotalMs  int64         `json:"totalMs"`
	Gathered int           `json:"gathered"` // 모으는 동안 구역 안에 있는 사람 수
	Players  []Entry       `json:"players"`  // 시작할 때 정해진 참가자. 성적순
	Crystals []world.Point `json:"crystals"` // 아직 남은 이벤트 결정
	Targets  []Target      `json:"targets"`  // 멈춰야 하는 칸
	Round    int           `json:"round"`    // 협동: 지금까지 성공한 횟수
	Rounds   int           `json:"rounds"`
	// MinPlayers 보다 적게 모이면 혼자서도 할 수 있는 다른 이벤트로 바뀐다.
	MinPlayers      int `json:"minPlayers"`
	MaxStake        int `json:"maxStake"`
	CrystalUnit     int `json:"crystalUnit"` // 결정을 거는 단위
	MaxCrystalStake int `json:"maxCrystalStake"`
}

type Target struct {
	world.Point
	Held bool `json:"held"` // 참가자가 멈춰 있는지
}

type current struct {
	id       int64
	kind     kind
	phase    Phase
	origin   world.Point
	deadline time.Time
	total    time.Duration
	gathered int
	entries  []*Entry
	crystals map[world.Point]struct{}
	targets  []world.Point
	held     int // 마지막으로 알린, 참가자가 멈춰 있는 목표 칸 수
	round    int
	onCancel func()
}

// Service 의 메서드는 Run 과 Current 를 빼고 모두 명령 큐 안에서 부른다.
type Service struct {
	World       *world.World
	Crystals    *crystal.Field
	Players     *player.Repository
	PlayerSvc   *player.Service
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster

	// Only 가 비어 있지 않으면 그 종류만 열린다. 테스트와 로컬 확인에 쓴다.
	Only string

	lastID   int64
	nextAuto time.Time // 다음에 저절로 열 때
	now      *current  // 열린 이벤트가 없으면 nil
}

// Open 은 at 을 가운데에 둔 구역에서 이벤트를 연다. 취소되면 onCancel 을 부른다.
func (s *Service) Open(at world.Point, onCancel func()) error {
	return s.open(at, time.Now(), onCancel)
}

func (s *Service) open(at world.Point, now time.Time, onCancel func()) error {
	if s.now != nil {
		return apperr.New(apperr.EventInProgress)
	}
	s.lastID++
	s.now = &current{
		id: s.lastID, kind: s.pick(), phase: Gathering,
		origin: world.Point{
			X: max(0, min(at.X-ZoneSize/2, s.World.Width()-ZoneSize)),
			Y: max(0, min(at.Y-ZoneSize/2, s.World.Height()-ZoneSize)),
		},
		deadline: now.Add(GatherTime), total: GatherTime,
		crystals: map[world.Point]struct{}{}, onCancel: onCancel,
	}
	s.now.gathered = len(s.inside())
	s.publish()
	return nil
}

func (s *Service) pick() kind {
	for _, k := range kinds {
		if k.id == s.Only {
			return k
		}
	}
	return kinds[rand.IntN(len(kinds))]
}

// Run 은 stop 이 닫힐 때까지 이벤트의 시간을 흘려보낸다.
func (s *Service) Run(stop <-chan struct{}) {
	ticker := time.NewTicker(tickInterval)
	defer ticker.Stop()
	for {
		select {
		case now := <-ticker.C:
			if err := s.Queue.Run(func() error { s.Tick(now); return nil }); err != nil {
				slog.Error("이벤트를 진행하지 못했습니다", "err", err)
			}
		case <-stop:
			return
		}
	}
}

// Tick 은 now 가 되었을 때 할 일을 한다: 저절로 열기, 인원 세기, 시작, 종료.
func (s *Service) Tick(now time.Time) {
	s.autoOpen(now)
	e := s.now
	if e == nil {
		return
	}
	due := !now.Before(e.deadline)
	switch {
	case e.phase == Running && due:
		s.finish(Ended)
	case e.phase == Running && e.kind.tick != nil:
		e.kind.tick(s)
	case e.phase == Betting && due:
		s.startRace(now)
	case e.phase == Gathering && due:
		s.begin(now)
	case e.phase == Gathering:
		if n := len(s.inside()); n != e.gathered {
			e.gathered = n
			s.publish()
		}
	}
}

// autoOpen 은 정해진 시각이 되면 이벤트를 연다. 이미 열려 있거나 접속한 사람이 없으면 이번은 건너뛴다.
func (s *Service) autoOpen(now time.Time) {
	due := !s.nextAuto.IsZero() && !now.Before(s.nextAuto)
	if due || s.nextAuto.IsZero() {
		s.nextAuto = now.Truncate(AutoInterval).Add(AutoInterval)
	}
	if !due || s.now != nil || len(s.Players.People()) == 0 {
		return
	}
	_ = s.open(world.Point{X: rand.IntN(s.World.Width()), Y: rand.IntN(s.World.Height())}, now, nil)
}

// begin 은 지금 구역 안에 있는 사람을 참가자로 정하고 이벤트를 시작한다.
func (s *Service) begin(now time.Time) {
	e := s.now
	players := s.inside()
	e.gathered = len(players)
	if len(players) < MinPlayers {
		s.cancel()
		return
	}
	s.evictBots()
	for _, p := range players {
		e.entries = append(e.entries, &Entry{ID: p.ID, Name: p.Name})
		p.Unlock(player.Interference)
	}
	if len(players) < e.kind.minPlayers || !e.kind.start(s) {
		s.fallback()
	}
	if e.phase == Gathering {
		s.enter(Running, now, e.kind.duration)
	} else {
		s.enter(e.phase, now, bettingTime)
	}
	s.publish()
}

// evictBots 는 구역 안에 있는 AI 플레이어를 밖으로 옮긴다. 참가자의 길을 막지 않게 하기 위해서다.
func (s *Service) evictBots() {
	for _, p := range s.Players.Online() {
		if !p.Bot || !s.InZone(p.Position()) {
			continue
		}
		if to, ok := s.PlayerSvc.FreeCell(func(pt world.Point) bool { return !s.InZone(pt) }); ok {
			s.PlayerSvc.Relocate(p, to, []world.Point{})
		}
	}
}

// InZone 은 열린 이벤트(모집 중 포함)의 구역 안인지다. 열린 이벤트가 없으면 false 다.
func (s *Service) InZone(pt world.Point) bool { return s.now != nil && s.now.contains(pt) }

// Gathering 은 사람을 모으는 중인지다.
func (s *Service) Gathering() bool { return s.now != nil && s.now.phase == Gathering }

// ZoneDistance 는 열린 이벤트의 구역까지 몇 칸 떨어져 있는지다. 구역 안이거나 열린 이벤트가 없으면 0 이다.
func (s *Service) ZoneDistance(pt world.Point) int {
	if s.now == nil {
		return 0
	}
	o := s.now.origin
	return max(0, o.X-pt.X, pt.X-(o.X+ZoneSize-1), o.Y-pt.Y, pt.Y-(o.Y+ZoneSize-1))
}

// fallback 은 뽑힌 종류를 할 수 없을 때, 할 수 있는 다른 종류로 바꾼다. 결정 이벤트는 언제나 할 수 있다.
func (s *Service) fallback() {
	e := s.now
	for _, i := range rand.Perm(len(kinds)) {
		if k := kinds[i]; k.id != e.kind.id && k.id != "crystals" && k.minPlayers <= len(e.entries) && k.start(s) {
			e.kind = k
			return
		}
	}
	e.kind = kinds[0]
	e.kind.start(s)
}

func (s *Service) enter(phase Phase, now time.Time, d time.Duration) {
	s.now.phase, s.now.total, s.now.deadline = phase, d, now.Add(d)
}

// Close 는 서버가 내려갈 때 부른다. 시작 전이면 취소하고, 진행 중이면 지금까지의 성적으로 끝낸다.
func (s *Service) Close() {
	switch {
	case s.now == nil:
	case s.now.phase == Running:
		s.finish(Ended)
	default:
		s.cancel()
	}
}

func (s *Service) cancel() {
	if s.now.onCancel != nil {
		s.now.onCancel()
	}
	s.finish(Cancelled)
}

func (s *Service) finish(phase Phase) {
	if phase == Ended && s.now.kind.finish != nil {
		s.now.kind.finish(s)
	}
	s.now.phase = phase
	clear(s.now.crystals)
	s.now.targets = nil
	s.publish()
	s.now = nil
}

// inside 는 구역 안에 있는 사람이다. AI 플레이어는 이벤트에 끼지 않는다.
func (s *Service) inside() []*player.Player {
	var out []*player.Player
	for _, p := range s.Players.People() {
		if s.now.contains(p.Position()) {
			out = append(out, p)
		}
	}
	return out
}

func (e *current) contains(pt world.Point) bool {
	return pt.X >= e.origin.X && pt.Y >= e.origin.Y && pt.X < e.origin.X+ZoneSize && pt.Y < e.origin.Y+ZoneSize
}

// started 는 참가자가 정해져서 구역이 막혀 있는지다.
func (e *current) started() bool { return e.phase == Betting || e.phase == Running }

// Fenced 는 from 에서 to 로 갈 때 구역 테두리에 막히는지다. 참가자는 나가지 못하고, 나머지 사람은 들어오지 못한다.
// 다시 접속하면서 테두리 반대쪽에 놓인 사람은 제자리로 갈 수 있다. p 가 nil 이면 블록이고, 어느 쪽으로도 넘지 못한다.
func (s *Service) Fenced(p *player.Player, from, to world.Point) bool {
	e := s.now
	if e == nil || !e.started() || e.contains(from) == e.contains(to) {
		return false
	}
	return p == nil || (e.entry(p.ID) != nil) == e.contains(from)
}

// CanMoveBlock 은 p 가 at 의 색상 블록을 움직여도 되는지다. 진행하는 동안 구역 안의 블록은 참가자만 움직인다.
func (s *Service) CanMoveBlock(p *player.Player, at world.Point) bool {
	e := s.now
	return e == nil || !e.started() || !e.contains(at) || e.entry(p.ID) != nil
}

// CanXRay 는 p 가 X선으로 순간이동해도 되는지다. 목표 칸에 멈추는 이벤트에서는 참가자가 쓸 수 없다.
func (s *Service) CanXRay(p *player.Player) bool {
	e := s.now
	return e == nil || !e.started() || e.kind.xray || e.entry(p.ID) == nil
}

// Moved 는 p 가 움직인 뒤에 부른다. 목표 칸을 비우려고 p 를 옮겨야 하면 그 칸을 돌려준다.
func (s *Service) Moved(p *player.Player) *world.Point {
	if e := s.now; e != nil && e.phase == Running && e.kind.moved != nil {
		return e.kind.moved(s, p)
	}
	return nil
}

// Reserved 는 이벤트 결정이나 목표 칸이 있어 다른 것을 놓으면 안 되는 칸인지다.
func (s *Service) Reserved(pt world.Point) bool {
	return s.HasCrystal(pt) || s.now != nil && slices.Contains(s.now.targets, pt)
}

func (e *current) entry(id string) *Entry {
	for _, x := range e.entries {
		if x.ID == id {
			return x
		}
	}
	return nil
}

// Current 는 지금 열린 이벤트와, 그때까지 반영된 마지막 SSE 이벤트 ID 다. 열린 이벤트가 없으면 nil 이다.
func (s *Service) Current() (*State, int64, error) {
	var out *State
	var lastEventID int64
	err := s.Queue.Run(func() error {
		out = s.Snapshot()
		lastEventID = s.Broadcaster.LastEventID()
		return nil
	})
	return out, lastEventID, err
}

// Snapshot 은 지금 열린 이벤트다. 없으면 nil 이다.
func (s *Service) Snapshot() *State {
	if s.now == nil {
		return nil
	}
	st := s.state()
	return &st
}

func (s *Service) state() State {
	e := s.now
	st := State{ID: e.id, Kind: e.kind.id, Phase: e.phase, X: e.origin.X, Y: e.origin.Y, Size: ZoneSize,
		LeftMs: max(0, time.Until(e.deadline).Milliseconds()), TotalMs: e.total.Milliseconds(),
		Gathered: e.gathered, Players: make([]Entry, 0, len(e.entries)), Crystals: make([]world.Point, 0, len(e.crystals)),
		Targets: make([]Target, 0, len(e.targets)), Round: e.round, Rounds: coopRounds,
		MinPlayers: e.kind.minPlayers, MaxStake: maxStake, CrystalUnit: crystalUnit, MaxCrystalStake: maxCrystalStake}
	for _, x := range e.entries {
		st.Players = append(st.Players, *x)
	}
	if e.kind.less != nil {
		slices.SortStableFunc(st.Players, e.kind.less)
	}
	for _, pt := range e.targets {
		st.Targets = append(st.Targets, Target{Point: pt, Held: s.holds(pt)})
	}
	for pt := range e.crystals {
		st.Crystals = append(st.Crystals, pt)
	}
	return st
}

// publish 는 어디 있든 찾아올 수 있게 맵 전체에 알린다.
func (s *Service) publish() { s.Broadcaster.Publish(realtime.ZoneEvent, s.state()) }
