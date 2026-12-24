package crystal

import (
	"math"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// Service 는 매일 0시(게임 시간대 기준)에 재화를 맵 곳곳에 새로 뿌린다.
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

// Scatter 는 구역의 빈칸에 넓이에 맞는 양의 재화를 더 뿌린다. 큐 안에서 부른다.
func (s *Service) Scatter(r world.Region) {
	n := int(math.Round(s.PerCell * float64(r.Area())))
	want := s.Field.Len() + n
	for attempts := 0; s.Field.Len() < want && attempts < n*50; attempts++ {
		p := r.RandomPoint()
		if s.World.TypeAt(p) == world.Empty && !s.Occupied(p) {
			s.Field.Add(p)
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
