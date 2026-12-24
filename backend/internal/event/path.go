package event

import (
	"cmp"
	"slices"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// 최적 경로 찾기: 목표 칸 하나에 되도록 적게 움직여 멈춘다.
// 시작한 자리가 저마다 다르므로, 그 자리에서의 최단 이동 수보다 얼마나 더 움직였는지로 겨룬다.
const (
	pathTime = 90 * time.Second
	// pathFinishReward 는 4등부터 목표 칸에 멈추기만 하면 받는 보상이다.
	pathFinishReward = 5
)

var pathRewards = []int{40, 25, 15}

func betterPath(a, b Entry) int {
	if a.Done != b.Done {
		return cmpBool(b.Done, a.Done)
	}
	if !a.Done {
		return 0
	}
	return cmp.Or(cmp.Compare(a.Count-a.Par, b.Count-b.Par), cmp.Compare(a.order, b.order))
}

func cmpBool(a, b bool) int {
	switch {
	case a == b:
		return 0
	case a:
		return 1
	default:
		return -1
	}
}

func (s *Service) startPath() bool {
	players := s.participants()
	if !s.placeTargets(1, players) {
		return false
	}
	for _, p := range players {
		moves, _ := s.reach(p.Position())
		s.now.entry(p.ID).Par = moves[s.now.targets[0]]
	}
	return true
}

func (s *Service) movedPath(p *player.Player) *world.Point {
	e := s.now
	arrived := p.Position() == e.targets[0]
	if x := e.entry(p.ID); x != nil && !x.Done {
		x.Count++
		if arrived {
			x.Done = true
			for _, other := range e.entries {
				if other.Done {
					x.order++
				}
			}
			if !slices.ContainsFunc(s.participants(), func(p *player.Player) bool { return !e.entry(p.ID).Done }) {
				s.finish(Ended)
				return nil
			}
		}
		defer s.publish()
	}
	if arrived {
		return s.awayFromTarget()
	}
	return nil
}

// CountBlockMove 는 최적 경로에서 블록을 옮긴 것도 이동 한 번으로 센다.
func (s *Service) CountBlockMove(p *player.Player) {
	e := s.now
	if e == nil || e.phase != Running || e.kind.id != "path" {
		return
	}
	if x := e.entry(p.ID); x != nil && !x.Done {
		x.Count++
		s.publish()
	}
}

func (s *Service) finishPath() {
	ranked := slices.Clone(s.now.entries)
	slices.SortStableFunc(ranked, func(a, b *Entry) int { return betterPath(*a, *b) })
	for i, x := range ranked {
		switch {
		case !x.Done:
		case i < len(pathRewards):
			s.reward(x, pathRewards[i])
		default:
			s.reward(x, pathFinishReward)
		}
	}
}
