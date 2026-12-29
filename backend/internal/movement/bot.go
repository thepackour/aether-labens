package movement

import (
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// 여기 함수들은 AI 플레이어(internal/bot)가 쓴다. 모두 명령 큐 안에서 부른다.

// Directions 는 움직일 수 있는 네 방향이다.
var Directions = [...]Direction{{0, -1}, {0, 1}, {-1, 0}, {1, 0}}

// Preview 는 p 가 from 에 있다고 치고 d 로 미끄러지면 어디서 멈출지다. 맵은 바꾸지 않는다.
func (s *Service) Preview(p *player.Player, from world.Point, d Direction) world.Point {
	return Slide(board{s, p, d}, from, d).End
}

// PreviewGoal 은 block 을 d 로 한 번 밀면 들어가는 같은 색 칸이다. 들어가지 않으면 false 다.
func (s *Service) PreviewGoal(block world.Point, d Direction) (world.Point, bool) {
	r := SlideBlock(board{s, nil, d}, block, d, s.World.Get(block).Value())
	return r.End, r.Scored
}

// MoveBot 은 AI 플레이어를 미끄러뜨리고 멈춘 칸과 주운 재화 수를 돌려준다. 재화는 maxCrystals 개까지만 줍고 나머지는 지나친다.
// 사람과 달리 금 간 블록은 깎지 않는다. 하루에 한 번만 다시 생겨서, 계속 돌아다니는 AI 가 모두 없애 버리기 때문이다.
func (s *Service) MoveBot(p *player.Player, d Direction, maxCrystals int) (to world.Point, crystals int) {
	from := p.Position()
	r := Slide(board{s, p, d}, from, d)
	if !r.Moved() {
		return from, 0
	}
	collected := []world.Point{}
	for _, pt := range r.Passed {
		if len(collected) < maxCrystals && s.Crystals.Take(pt) {
			collected = append(collected, pt)
		}
	}
	p.MoveTo(r.End)
	s.Players.Reindex(p, &from)
	s.publishMove(p, from, r.End, collected)
	return r.End, len(collected)
}

// PushBot 은 AI 플레이어가 색상 블록을 색 칸에 넣는다. 한 번에 들어가지 않거나 오늘 횟수를 다 썼으면 하지 않는다.
func (s *Service) PushBot(p *player.Player, block world.Point, d Direction) bool {
	today := s.PlayerSvc.Today()
	if s.World.TypeAt(block) != world.Color || !s.Events.CanMoveBlock(p, block) || p.ColorMovesLeft(today, s.DailyMoves) <= 0 {
		return false
	}
	goal, ok := s.PreviewGoal(block, d)
	if !ok {
		return false
	}
	p.UseColorMove(today)
	s.harvest(p, block, goal, s.World.Get(block).Value())
	return true
}
