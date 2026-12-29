package crystal

import (
	"log/slog"
	"math"
	"math/rand/v2"
	"slices"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	// growInterval 마다 사람이 없는 청크에 재화를 하나씩 더 놓는다.
	growInterval = 10 * time.Minute
	// chunkMax 개가 있는 청크에는 더 놓지 않는다. 아무도 없는 동안 끝없이 쌓이지 않게 한다.
	chunkMax = 25
)

// Service 는 매일 0시(게임 시간대 기준)에 재화를 맵 곳곳에 새로 뿌리고, 낮 동안에도 조금씩 더 놓는다.
type Service struct {
	Field       *Field
	World       *world.World
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster
	Location    *time.Location
	// PerCell 은 한 칸에 뿌리는 양이다. 맵이 넓어져도 밀도가 같다.
	PerCell float64
	// Occupied 는 플레이어가 서 있거나 다시 접속할 칸처럼, 재화를 놓지 않을 칸인지다. player 패키지와 순환하지 않게 함수로 받는다.
	Occupied func(world.Point) bool
	// People 은 접속 중인 사람들이 있는 칸이다. AI 플레이어는 뺀다.
	People func() []world.Point
}

// Respawn 은 재화를 모두 지우고 새로 뿌린다. notify 면 모두에게 resync 를 보낸다.
func (s *Service) Respawn(notify bool) error {
	return s.Queue.Run(func() error {
		s.Field.Clear()
		s.Scatter(world.Region{X0: 1, Y0: 1, X1: s.World.Width() - 1, Y1: s.World.Height() - 1})
		if notify {
			s.Broadcaster.Publish(realtime.Resync, map[string]string{"reason": "daily-crystals"})
		}
		return nil
	})
}

// Scatter 는 구역에서 줍기 쉬운 칸에 넓이에 맞는 양의 재화를 더 뿌린다. 큐 안에서 부른다.
func (s *Service) Scatter(r world.Region) {
	n := int(math.Round(s.PerCell * float64(r.Area())))
	for _, p := range s.spots() {
		if n <= 0 {
			return
		}
		if p.X >= r.X0 && p.Y >= r.Y0 && p.X < r.X1 && p.Y < r.Y1 {
			s.Field.Add(p)
			n--
		}
	}
}

// spots 는 지금 재화를 놓을 수 있는 줍기 쉬운 칸들을 무작위 순서로 돌려준다.
func (s *Service) spots() []world.Point {
	out := slices.DeleteFunc(easyCells(s.World), func(p world.Point) bool { return s.Field.Has(p) || s.Occupied(p) })
	rand.Shuffle(len(out), func(i, j int) { out[i], out[j] = out[j], out[i] })
	return out
}

// Grow 는 사람이 없고 재화가 chunkMax 개보다 적은 청크마다 하나씩 더 놓고, 놓은 자리를 근처 접속자에게 알린다.
func (s *Service) Grow() (int, error) {
	added := []world.Point{}
	err := s.Queue.Run(func() error {
		type chunk struct{ x, y int }
		skip := map[chunk]bool{}
		for _, p := range s.People() {
			skip[chunk{p.ChunkX(), p.ChunkY()}] = true
		}
		count := map[chunk]int{}
		for _, p := range s.Field.Snapshot() {
			c := chunk{p.ChunkX(), p.ChunkY()}
			if count[c]++; count[c] >= chunkMax {
				skip[c] = true
			}
		}
		for _, p := range s.spots() {
			if c := (chunk{p.ChunkX(), p.ChunkY()}); !skip[c] {
				skip[c] = true // 한 번에 하나만
				s.Field.Add(p)
				added = append(added, p)
			}
		}
		if len(added) > 0 {
			s.Broadcaster.Publish(realtime.CrystalsAdded, map[string][]world.Point{"added": added}, added...)
		}
		return nil
	})
	return len(added), err
}

// RunGrow 는 stop 이 닫힐 때까지 growInterval 마다 Grow 한다.
func (s *Service) RunGrow(stop <-chan struct{}) {
	ticker := time.NewTicker(growInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			if _, err := s.Grow(); err != nil {
				slog.Error("재화를 더 놓지 못했습니다", "err", err)
			}
		case <-stop:
			return
		}
	}
}

// RunDaily 는 stop 이 닫힐 때까지 매일 0시에 before 를 부르고 Respawn 한다.
// before 에서 바꾼 맵도 Respawn 이 보내는 resync 로 함께 전해진다.
func (s *Service) RunDaily(stop <-chan struct{}, before func()) {
	for {
		timer := time.NewTimer(time.Until(NextMidnight(time.Now(), s.Location)))
		select {
		case <-timer.C:
			before()
			_ = s.Respawn(true)
		case <-stop:
			timer.Stop()
			return
		}
	}
}

func NextMidnight(now time.Time, loc *time.Location) time.Time {
	t := now.In(loc)
	return time.Date(t.Year(), t.Month(), t.Day()+1, 0, 0, 0, 0, loc)
}
