// Package event 는 맵의 한 구역에서 열리는 이벤트를 맡는다.
//
// 이벤트가 열리면 GatherTime 동안 사람을 모으고, 그때 구역 안에 있던 사람들끼리만 이벤트를 진행한다.
// 맵 전체에서 한 번에 하나만 열린다. 상태는 메모리에만 두어, 서버를 다시 켜면 사라진다.
package event

import (
	"cmp"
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
	Running   Phase = "running"
	Ended     Phase = "ended"
	Cancelled Phase = "cancelled"
)

// kind 는 이벤트 한 종류다. 새 종류는 kinds 에 더하면 랜덤으로 뽑힌다.
type kind struct {
	id       string // 프론트의 game/zoneEvent.ts 와 맞춘다
	duration time.Duration
	start    func(*Service)
}

var kinds = []kind{
	{id: "crystals", duration: crystalTime, start: (*Service).startCrystals},
}

// Entry 는 참가자 한 명의 성적이다.
type Entry struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Count int    `json:"count"`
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
	onCancel func()
}

// Service 의 메서드는 Run 과 Current 를 빼고 모두 명령 큐 안에서 부른다.
type Service struct {
	World       *world.World
	Crystals    *crystal.Field
	Players     *player.Repository
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster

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
		id: s.lastID, kind: kinds[rand.IntN(len(kinds))], phase: Gathering,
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
	if !due || s.now != nil || len(s.Players.Online()) == 0 {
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
		s.Cancel()
		return
	}
	for _, p := range players {
		e.entries = append(e.entries, &Entry{ID: p.ID, Name: p.Name})
		p.Unlock(player.Interference)
	}
	e.phase, e.total, e.deadline = Running, e.kind.duration, now.Add(e.kind.duration)
	e.kind.start(s)
	s.publish()
}

// Cancel 은 아직 시작하지 않은 이벤트를 없던 일로 한다.
func (s *Service) Cancel() {
	if s.now == nil || s.now.phase != Gathering {
		return
	}
	if s.now.onCancel != nil {
		s.now.onCancel()
	}
	s.finish(Cancelled)
}

func (s *Service) finish(phase Phase) {
	s.now.phase = phase
	clear(s.now.crystals)
	s.publish()
	s.now = nil
}

func (s *Service) inside() []*player.Player {
	var out []*player.Player
	for _, p := range s.Players.Online() {
		if s.now.contains(p.Position()) {
			out = append(out, p)
		}
	}
	return out
}

func (e *current) contains(pt world.Point) bool {
	return pt.X >= e.origin.X && pt.Y >= e.origin.Y && pt.X < e.origin.X+ZoneSize && pt.Y < e.origin.Y+ZoneSize
}

// Fenced 는 p 가 to 로 가면 구역을 벗어나는지다. 진행하는 동안 참가자는 구역 밖으로 나가지 못한다.
// 다시 접속하면서 구역 밖에 놓인 참가자는 막지 않아, 스스로 돌아올 수 있다.
func (s *Service) Fenced(p *player.Player, to world.Point) bool {
	e := s.now
	return e != nil && e.phase == Running && e.entry(p.ID) != nil && e.contains(p.Position()) && !e.contains(to)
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
		if s.now != nil {
			st := s.state()
			out = &st
		}
		lastEventID = s.Broadcaster.LastEventID()
		return nil
	})
	return out, lastEventID, err
}

func (s *Service) state() State {
	e := s.now
	st := State{ID: e.id, Kind: e.kind.id, Phase: e.phase, X: e.origin.X, Y: e.origin.Y, Size: ZoneSize,
		LeftMs: max(0, time.Until(e.deadline).Milliseconds()), TotalMs: e.total.Milliseconds(),
		Gathered: e.gathered, Players: make([]Entry, 0, len(e.entries)), Crystals: make([]world.Point, 0, len(e.crystals))}
	for _, x := range e.entries {
		st.Players = append(st.Players, *x)
	}
	slices.SortStableFunc(st.Players, func(a, b Entry) int { return cmp.Compare(b.Count, a.Count) })
	for pt := range e.crystals {
		st.Crystals = append(st.Crystals, pt)
	}
	return st
}

// publish 는 어디 있든 찾아올 수 있게 맵 전체에 알린다.
func (s *Service) publish() { s.Broadcaster.Publish(realtime.ZoneEvent, s.state()) }
