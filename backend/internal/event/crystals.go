package event

import (
	"cmp"
	"math/rand/v2"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// 재화 다수 생성: 구역에 에테르 결정이 쏟아지고, 참가자끼리 먼저 줍는다.
// 혼자서는 초단파 에너지 값(90개)보다 적게 나와, 이벤트를 되풀이해 재화를 불릴 수 없다.
const (
	crystalTime       = time.Minute
	crystalsBase      = 30
	crystalsPerPlayer = 15
	crystalsMax       = 120
)

func moreCrystals(a, b Entry) int { return cmp.Compare(b.Count, a.Count) }

func (s *Service) finishCrystals() {
	for _, x := range s.now.entries {
		x.Reward = x.Count // 주울 때 이미 받았다
	}
}

func (s *Service) startCrystals() bool {
	e := s.now
	var free []world.Point
	for y := e.origin.Y; y < e.origin.Y+ZoneSize; y++ {
		for x := e.origin.X; x < e.origin.X+ZoneSize; x++ {
			pt := world.Point{X: x, Y: y}
			if _, taken := s.Players.OnlineAt(pt); !taken && s.World.TypeAt(pt) == world.Empty && !s.Crystals.Has(pt) {
				free = append(free, pt)
			}
		}
	}
	rand.Shuffle(len(free), func(i, j int) { free[i], free[j] = free[j], free[i] })
	n := min(len(free), crystalsMax, crystalsBase+crystalsPerPlayer*len(e.entries))
	for _, pt := range free[:n] {
		e.crystals[pt] = struct{}{}
	}
	return true
}

// HasCrystal 은 그 칸에 이벤트 결정이 있는지다.
func (s *Service) HasCrystal(pt world.Point) bool {
	if s.now == nil {
		return false
	}
	_, ok := s.now.crystals[pt]
	return ok
}

// Collect 는 p 가 지나간 칸의 이벤트 결정을 줍고 그 자리들을 돌려준다. 참가자가 아니면 줍지 못한다.
// 재화를 더하는 것은 부르는 쪽이 한다.
func (s *Service) Collect(p *player.Player, passed ...world.Point) []world.Point {
	if s.now == nil || s.now.phase != Running {
		return nil
	}
	entry := s.now.entry(p.ID)
	if entry == nil {
		return nil
	}
	var got []world.Point
	for _, pt := range passed {
		if s.HasCrystal(pt) {
			delete(s.now.crystals, pt)
			got = append(got, pt)
		}
	}
	if len(got) == 0 {
		return nil
	}
	entry.Count += len(got)
	s.Broadcaster.Publish(realtime.ZoneCollected, struct {
		By        string        `json:"by"`
		Count     int           `json:"count"` // 이 참가자가 지금까지 주운 수
		Collected []world.Point `json:"collected"`
	}{p.ID, entry.Count, got})
	if len(s.now.crystals) == 0 {
		s.finish(Ended) // 다 주웠으면 기다리지 않는다
	}
	return got
}
