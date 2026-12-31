package movement

import (
	"math/rand/v2"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	// 색상 블록(에테르 클러스터)을 같은 색 칸에 넣으면 재화가 MinYield~MaxYield 개 나온다. 어느 개수든 확률이 같다.
	MinYield = 8
	MaxYield = 16
	// GlowingYield 는 자외선 에너지로 빛나는 블록에서 재화가 몇 배로 나오는지다.
	GlowingYield = 5
	// cellsPerGoal 칸마다 색 칸을 하나씩 둔다. 색상 블록과 같은 밀도다.
	cellsPerGoal = 90
)

// harvest 는 블록을 색 칸에 넣고 얻은 재화 수도 돌려준다. AI 플레이어는 재화를 받지 않는다. 둘 다 사라지고, 같은 색의 블록과 칸이 맵의 다른 곳에 새로 생긴다.
// 다른 플레이어가 자외선으로 빛나게 해 둔 블록이었다면 그 플레이어에게 에너지를 돌려준다.
func (s *Service) harvest(p *player.Player, from, goal world.Point, color int) ([]CellChange, int, int64) {
	yield := MinYield + rand.IntN(MaxYield-MinYield+1)
	for _, other := range s.Players.All() {
		if !other.TakeGlow(from) {
			continue
		}
		if other == p {
			yield *= GlowingYield
		} else {
			other.AddEnergy(player.UltravioletEnergy, 1)
		}
	}
	if p.Bot {
		yield = 0
	} else {
		p.EarnCrystals(yield)
		p.RecordGoal(time.Now())
	}

	s.World.Set(from, s.World.Get(from).WithoutBlock())
	s.World.Set(goal, world.EmptyCell)
	cells := []world.Point{from, goal}
	for _, t := range []world.CellType{world.Color, world.Goal} {
		if pt, ok := s.randomFree(func(pt world.Point) bool { return pt == from || pt == goal }); ok {
			s.World.Set(pt, world.NewCell(t, color))
			cells = append(cells, pt)
		}
	}

	changed := make([]CellChange, 0, len(cells))
	for _, pt := range cells {
		c := s.change(pt)
		changed = append(changed, c)
		s.Broadcaster.Publish(realtime.CellChanged, c, pt)
	}
	e := s.Broadcaster.Publish(realtime.BlockScored, struct {
		By    string      `json:"by"`
		At    world.Point `json:"at"`
		Color int         `json:"color"`
	}{p.ID, goal, color}, goal, p.Position())
	return changed, yield, e.ID
}

// EnsureGoals 는 맵에 색 칸이 모자라면 채운다. 색 칸이 없던 때 저장된 맵도 서버가 켜질 때 이걸로 채워진다.
func (s *Service) EnsureGoals() error {
	return s.Queue.Run(func() error {
		var count [world.ColorCount]int
		total := 0
		for _, chunk := range s.World.Chunks() {
			for _, b := range chunk.Bytes() {
				c := world.Cell(b)
				if c.Type() == world.Color {
					c = c.WithoutBlock() // 블록 밑에 깔린 색 칸도 센다
				}
				if c.Type() == world.Goal {
					count[c.Value()%world.ColorCount]++
					total++
				}
			}
		}
		for want := s.World.Width() * s.World.Height() / cellsPerGoal; total < want; total++ {
			pt, ok := s.randomFree(func(world.Point) bool { return false })
			if !ok {
				return nil
			}
			color := 0
			for i, n := range count {
				if n < count[color] {
					color = i
				}
			}
			s.World.Set(pt, world.NewCell(world.Goal, color))
			count[color]++
		}
		return nil
	})
}

// randomFree 는 재화도 플레이어도 없는 빈칸 하나를 고른다. avoid 인 칸은 고르지 않는다.
// 접속하지 않은 플레이어가 돌아올 칸도 피하지만, 남은 빈칸이 그런 칸뿐이면 고른다.
func (s *Service) randomFree(avoid func(world.Point) bool) (world.Point, bool) {
	b := s.board()
	w, h := s.World.Width(), s.World.Height()
	start := rand.IntN(w * h)
	free := func(pt world.Point) bool {
		return s.World.TypeAt(pt) == world.Empty && !b.Occupied(pt) && !b.HasCrystal(pt) && !avoid(pt)
	}
	for range 1000 {
		if pt := (world.Point{X: rand.IntN(w), Y: rand.IntN(h)}); free(pt) && !s.Players.AwayAt(pt) {
			return pt, true
		}
	}
	// 맵이 거의 꽉 찼으면 처음부터 훑는다
	var last world.Point
	found := false
	for i := range w * h {
		n := (start + i) % (w * h)
		if pt := (world.Point{X: n % w, Y: n / w}); free(pt) {
			if !s.Players.AwayAt(pt) {
				return pt, true
			}
			last, found = pt, true
		}
	}
	return last, found
}
