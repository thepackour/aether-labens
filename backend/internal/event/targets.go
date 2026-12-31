package event

import (
	"math/rand/v2"
	"slices"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// minTargetMoves 는 누구에게나 목표 칸까지 적어도 이만큼은 움직여야 한다는 뜻이다. 한 번에 닿으면 싱겁다.
const minTargetMoves = 2

var sides = []world.Point{{X: 0, Y: -1}, {X: 0, Y: 1}, {X: -1, Y: 0}, {X: 1, Y: 0}}

// reach 는 구역 안에서 start 에서 미끄러져 멈출 수 있는 칸마다 최소 이동 수를 구한다. 다른 플레이어는 없다고 본다.
// firm 은 부서지거나 움직이지 않는 것(벽, 테두리)에 막혀 멈출 수 있는 칸이다.
func (s *Service) reach(start world.Point) (moves map[world.Point]int, firm map[world.Point]bool) {
	e := s.now
	moves, firm = map[world.Point]int{start: 0}, map[world.Point]bool{}
	for queue := []world.Point{start}; len(queue) > 0; queue = queue[1:] {
		from := queue[0]
		for _, d := range sides {
			at := from
			next := at.Offset(d.X, d.Y)
			for e.contains(next) && !s.World.TypeAt(next).Solid() {
				at, next = next, next.Offset(d.X, d.Y)
			}
			if at == from {
				continue
			}
			if !e.contains(next) || s.World.TypeAt(next) == world.Wall {
				firm[at] = true
			}
			if _, seen := moves[at]; !seen {
				moves[at] = moves[from] + 1
				queue = append(queue, at)
			}
		}
	}
	return moves, firm
}

// placeTargets 는 players 모두가 갈 수 있는 빈칸 n 개를 목표 칸으로 정한다. 모자라면 아무것도 바꾸지 않고 false 다.
// 되도록 모두에게 멀고, 사람마다 거리 차이가 작은 칸을 고른다.
func (s *Service) placeTargets(n int, players []*player.Player) bool {
	near, far := map[world.Point]int{}, map[world.Point]int{}
	count, firm := map[world.Point]int{}, map[world.Point]bool{}
	for _, p := range players {
		moves, f := s.reach(p.Position())
		for pt, m := range moves {
			if count[pt] == 0 || m < near[pt] {
				near[pt] = m
			}
			far[pt] = max(far[pt], m)
			count[pt]++
			firm[pt] = firm[pt] || f[pt]
		}
	}
	var candidates []world.Point
	for pt, c := range count {
		_, taken := s.Players.OnlineAt(pt)
		if c == len(players) && near[pt] >= minTargetMoves && firm[pt] && !taken &&
			s.World.TypeAt(pt) == world.Empty && !s.Crystals.Has(pt) {
			candidates = append(candidates, pt)
		}
	}
	if len(candidates) < n {
		return false
	}
	rand.Shuffle(len(candidates), func(i, j int) { candidates[i], candidates[j] = candidates[j], candidates[i] })
	score := func(pt world.Point) int { return 2*min(near[pt], 4) - (far[pt] - near[pt]) }
	slices.SortStableFunc(candidates, func(a, b world.Point) int { return score(b) - score(a) })
	s.now.targets = slices.Clone(candidates[:n])
	return true
}

// participants 는 접속해 있는 참가자다.
func (s *Service) participants() []*player.Player {
	var out []*player.Player
	for _, x := range s.now.entries {
		if p, ok := s.Players.ByID(x.ID); ok && p.Online() {
			out = append(out, p)
		}
	}
	return out
}

// holds 는 참가자가 그 칸에 멈춰 있는지다.
func (s *Service) holds(pt world.Point) bool {
	p, ok := s.Players.OnlineAt(pt)
	return ok && s.now.entry(p.ID) != nil
}

// awayFromTarget 은 목표 칸에 멈춘 사람을 옮길 칸이다. 목표 칸에 서 있으면 다음 사람이 멈출 수 없다.
func (s *Service) awayFromTarget() *world.Point {
	moves, _ := s.reach(s.now.targets[0])
	var free []world.Point
	for pt := range moves {
		if _, taken := s.Players.OnlineAt(pt); !taken && !s.Reserved(pt) && !s.Crystals.Has(pt) && s.World.TypeAt(pt) == world.Empty {
			free = append(free, pt)
		}
	}
	if len(free) == 0 {
		return nil
	}
	return &free[rand.IntN(len(free))]
}

// reward 는 참가자에게 에테르 결정을 준다. 맵에서 주운 것이 아니라 수집 업적에는 세지 않는다.
func (s *Service) reward(x *Entry, n int) {
	if p, ok := s.Players.ByID(x.ID); ok {
		p.EarnCrystals(n)
		x.Reward += n
	}
}
