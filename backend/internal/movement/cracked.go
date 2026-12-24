package movement

import (
	"math/rand/v2"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

// RefillCracked 는 부서져서 줄어든 금 간 블록을 처음 밀도까지 무작위 빈칸에 새로 놓고, 놓은 수를 돌려준다.
// 남아 있는 블록은 자리도 내구도도 그대로 둔다. 바뀐 칸은 따로 알리지 않으므로, 부르는 쪽이 resync 를 보내야 한다.
func (s *Service) RefillCracked() (int, error) {
	placed := 0
	err := s.Queue.Run(func() error {
		// 붙어 있는 금 간 블록은 밀어도 깨지지 않아, 바로 옆에 놓으면 플레이어가 갇힐 수 있다.
		// 접속하지 않은 플레이어도 그 자리로 돌아오므로 함께 피한다. AI 플레이어는 All 에 없어 Online 으로 더한다
		near := map[world.Point]bool{}
		for _, p := range append(s.Players.All(), s.Players.Online()...) {
			at := p.Position()
			near[at] = true
			for _, d := range directions {
				near[at.Offset(d.DX, d.DY)] = true
			}
		}
		for missing := s.World.CrackedTarget() - s.World.Count(world.Cracked); placed < missing; placed++ {
			pt, ok := s.randomFree(func(pt world.Point) bool { return near[pt] })
			if !ok {
				return nil
			}
			s.World.Set(pt, world.NewCell(world.Cracked, 1+rand.IntN(world.MaxCrackedDurability)))
		}
		return nil
	})
	return placed, err
}
