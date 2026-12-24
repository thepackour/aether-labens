package bot

import (
	"math"
	"math/rand/v2"
	"slices"

	"github.com/thepackour/aether-labens/backend/internal/movement"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	// minSteps ~ maxSteps 번 움직여 닿는 칸을 목적지로 고른다.
	minSteps = 2
	maxSteps = 6
	// roomyStops 곳보다 적게 돌아다닐 수 있으면 좁은 곳에 갇힌 것으로 본다.
	roomyStops = 150
)

// distance 는 가로와 세로 가운데 먼 쪽의 칸 수다. 화면에 들어오는지와 같은 기준이다.
func distance(a, b world.Point) int {
	return max(a.X-b.X, b.X-a.X, a.Y-b.Y, b.Y-a.Y)
}

// nearest 는 가장 가까운 사람까지의 거리다. 사람이 없으면 아주 큰 값이다.
func nearest(pt world.Point, people []world.Point) int {
	best := math.MaxInt
	for _, p := range people {
		best = min(best, distance(pt, p))
	}
	return best
}

// crossesZone 은 from 에서 to 까지 미끄러질 때 이벤트 구역을 지나거나 거기 멈추는지다.
func (s *Service) crossesZone(from, to world.Point, d movement.Direction) bool {
	for at := from; at != to; {
		at = at.Offset(d.DX, d.DY)
		if s.Events.InZone(at) {
			return true
		}
	}
	return false
}

// approachesZone 은 사람을 모으는 이벤트 구역 쪽으로 다가가는 것인지다.
func (s *Service) approachesZone(from, to world.Point) bool {
	return s.Events.Gathering() && s.Events.ZoneDistance(to) < s.Events.ZoneDistance(from)
}

// options 는 엉뚱하게 움직일 때 고를 수 있는 방향이다. 이벤트 구역으로 가는 방향은 뺀다.
func (s *Service) options(p *player.Player) []movement.Direction {
	var out []movement.Direction
	from := p.Position()
	for _, d := range movement.Directions {
		to := s.Movement.Preview(p, from, d)
		if to != from && !s.crossesZone(from, to, d) && !s.approachesZone(from, to) {
			out = append(out, d)
		}
	}
	return out
}

// wayOut 은 이벤트 구역 안에서 가장 적게 움직여 밖에 멈추는 길의 첫 방향이다. 나갈 길이 없으면 false 다.
func (s *Service) wayOut(p *player.Player) (movement.Direction, bool) {
	start := p.Position()
	first := map[world.Point]movement.Direction{start: {}}
	for queue := []world.Point{start}; len(queue) > 0; queue = queue[1:] {
		from := queue[0]
		for _, d := range movement.Directions {
			to := s.Movement.Preview(p, from, d)
			if _, seen := first[to]; seen {
				continue
			}
			first[to] = first[from]
			if from == start {
				first[to] = d
			}
			if s.allowed(to) {
				return first[to], true
			}
			queue = append(queue, to)
		}
	}
	return movement.Direction{}, false
}

// cramped 는 from 에서 아무리 움직여도 몇 곳 안에서만 맴도는지다. 벽으로 둘러싸인 구석이 그렇다.
func (s *Service) cramped(p *player.Player, from world.Point) bool {
	seen := map[world.Point]bool{from: true}
	for queue := []world.Point{from}; len(queue) > 0; queue = queue[1:] {
		for _, d := range movement.Directions {
			to := s.Movement.Preview(p, queue[0], d)
			if seen[to] {
				continue
			}
			seen[to] = true
			if len(seen) >= roomyStops {
				return false
			}
			queue = append(queue, to)
		}
	}
	return true
}

// plan 은 목적지를 하나 골라 가장 짧은 길을 돌려준다. 갈 만한 곳이 없으면 nil 이다.
func (s *Service) plan(p *player.Player, people []world.Point) []step {
	start := p.Position()
	type visit struct {
		from  world.Point
		d     movement.Direction
		steps int
	}
	seen := map[world.Point]visit{start: {}}
	var goals []world.Point
	for queue := []world.Point{start}; len(queue) > 0; queue = queue[1:] {
		from := queue[0]
		if seen[from].steps >= maxSteps {
			break
		}
		for _, d := range movement.Directions {
			to := s.Movement.Preview(p, from, d)
			if _, ok := seen[to]; ok || s.crossesZone(from, to, d) {
				continue
			}
			v := visit{from, d, seen[from].steps + 1}
			seen[to] = v
			queue = append(queue, to)
			if v.steps >= minSteps && distance(start, to) <= roamDistance && nearest(to, people) > closeToPeople && !s.approachesZone(start, to) {
				goals = append(goals, to)
			}
		}
	}
	if len(goals) == 0 {
		return nil
	}

	var path []step
	for at := goals[rand.IntN(len(goals))]; at != start; at = seen[at].from {
		path = append(path, step{seen[at].d, at})
	}
	slices.Reverse(path)
	return path
}

// findPush 는 p 의 화면 안에서 한 번 밀면 색 칸에 들어가고, 사람에게 양보하지 않아도 되는 블록을 찾는다.
func (s *Service) findPush(p *player.Player, people []world.Point) (push, bool) {
	view := s.Movement.ViewRadius
	if p.ColorMovesLeft(s.PlayerSvc.Today(), s.Movement.DailyMoves) <= 0 {
		return push{}, false
	}
	var found []push
	at := p.Position()
	for y := at.Y - view; y <= at.Y+view; y++ {
		for x := at.X - view; x <= at.X+view; x++ {
			block := world.Point{X: x, Y: y}
			if s.World.TypeAt(block) != world.Color {
				continue
			}
			for _, d := range movement.Directions {
				if a := (push{block, d}); s.mine(a, people) {
					found = append(found, a)
				}
			}
		}
	}
	if len(found) == 0 {
		return push{}, false
	}
	return found[rand.IntN(len(found))], true
}

// mine 은 AI 가 넣어도 되는 블록인지다. 이벤트 구역에 걸치거나, 사람이 가까이 있거나, 자외선으로 빛나게 해 둔 블록은 양보한다.
func (s *Service) mine(a push, people []world.Point) bool {
	goal, ok := s.Movement.PreviewGoal(a.block, a.d)
	if !ok || s.Events.InZone(a.block) || s.Events.InZone(goal) || nearest(a.block, people) <= yieldDistance || nearest(goal, people) <= yieldDistance {
		return false
	}
	for _, p := range s.Players.All() {
		if p.IsGlowing(a.block) {
			return false
		}
	}
	return true
}
