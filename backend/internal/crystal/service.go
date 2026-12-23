package crystal

import (
	"math/rand/v2"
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
	Daily       int
	// Occupied 는 접속 중인 플레이어가 서 있는 칸인지다. player 패키지와 순환하지 않게 함수로 받는다.
	Occupied func(world.Point) bool
}

// Respawn 은 재화를 모두 지우고 새로 뿌린다. notify 면 모두에게 resync 를 보낸다.
func (s *Service) Respawn(notify bool) error {
	return s.Queue.Run(func() error {
		s.Field.Clear()
		w, h := s.World.Width(), s.World.Height()
		for attempts := 0; s.Field.Len() < s.Daily && attempts < s.Daily*50; attempts++ {
			p := world.Point{X: 1 + rand.IntN(w-2), Y: 1 + rand.IntN(h-2)}
			if s.World.TypeAt(p) == world.Empty && !s.Occupied(p) {
				s.Field.Add(p)
			}
		}
		if notify {
			s.Broadcaster.Publish(realtime.Resync, map[string]string{"reason": "daily-crystals"})
		}
		return nil
	})
}

// RunDaily 는 stop 이 닫힐 때까지 매일 0시에 Respawn 한다.
func (s *Service) RunDaily(stop <-chan struct{}) {
	for {
		timer := time.NewTimer(time.Until(NextMidnight(time.Now(), s.Location)))
		select {
		case <-timer.C:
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
