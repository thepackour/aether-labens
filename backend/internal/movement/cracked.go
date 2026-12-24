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
		// 붙어 있는 금 간 블록은 밀어도 깨지지 않아, 바로 옆에 놓으면 플레이어가 갇힐 수 있다
		var beside []world.Point
		for _, p := range s.Players.Online() {
			for _, d := range directions {
				beside = append(beside, p.Position().Offset(d.DX, d.DY))
			}
		}
		for missing := s.World.CrackedTarget() - s.World.Count(world.Cracked); placed < missing; placed++ {
			pt, ok := s.randomFree(beside...)
			if !ok {
				return nil
			}
			s.World.Set(pt, world.NewCell(world.Cracked, 1+rand.IntN(world.MaxCrackedDurability)))
		}
		return nil
	})
	return placed, err
}
