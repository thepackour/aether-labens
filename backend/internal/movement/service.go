package movement

import (
	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/event"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

type CellChange struct {
	X    int `json:"x"`
	Y    int `json:"y"`
	Cell int `json:"cell"`
}

type MoveResponse struct {
	From         world.Point       `json:"from"`
	To           world.Point       `json:"to"`
	Collected    []world.Point     `json:"collected"`
	ChangedCells []CellChange      `json:"changedCells"`
	Warp         *world.Point      `json:"warp"`   // 멈춘 뒤 이벤트 때문에 옮겨졌으면 그 칸
	Scored       int               `json:"scored"` // 이번 이동으로 얻은 점수
	Me           player.MyResponse `json:"me"`
	EventID      int64             `json:"eventId"`
}

// Service 의 모든 계산은 명령 큐에서 하나씩 순서대로 처리된다.
type Service struct {
	World       *world.World
	Crystals    *crystal.Field
	Events      *event.Service
	Players     *player.Repository
	PlayerSvc   *player.Service
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster
	ViewRadius  int
	DailyMoves  int
}

func (s *Service) MovePlayer(p *player.Player, d Direction) (MoveResponse, error) {
	var out MoveResponse
	err := s.Queue.Run(func() error {
		if !p.Online() {
			return apperr.New(apperr.PlayerOffline)
		}
		r := Slide(board{s, p, d}, p.Position(), d)

		collected := []world.Point{}
		for _, pt := range r.Passed {
			if s.Crystals.Take(pt) {
				collected = append(collected, pt)
			}
		}
		collected = append(collected, s.Events.Collect(p, r.Passed...)...)
		p.CollectCrystals(len(collected))
		if len(r.Passed) >= player.ContractionDistance {
			p.Unlock(player.Contraction)
		}

		from := r.Start
		p.MoveTo(r.End)
		s.Players.Reindex(p, &from)

		changed := []CellChange{}
		if r.Moved() {
			changed = s.applyHit(r.Hit)
		} else if s.trapped(from) {
			p.Unlock(player.Schrodinger)
		}

		e := s.publishMove(p, from, r.End, collected)

		var warp *world.Point
		if r.Moved() {
			if warp = s.Events.Moved(p); warp != nil {
				s.PlayerSvc.Relocate(p, *warp, []world.Point{})
			}
		}

		out = MoveResponse{From: from, To: r.End, Collected: collected, ChangedCells: changed, Warp: warp,
			Me: s.PlayerSvc.ToMyResponse(p, nil), EventID: e.ID}
		return nil
	})
	return out, err
}

func (s *Service) publishMove(p *player.Player, from, to world.Point, collected []world.Point) realtime.Event {
	points := append([]world.Point{from, to}, collected...)
	return s.Broadcaster.Publish(realtime.PlayerMoved, struct {
		ID         string        `json:"id"`
		Name       string        `json:"name"`
		ColorIndex int           `json:"colorIndex"`
		Score      int           `json:"score"`
		Element    int           `json:"element"`
		Electrons  int           `json:"electrons"`
		Look       player.Look   `json:"look"`
		Bot        bool          `json:"bot"`
		From       world.Point   `json:"from"`
		To         world.Point   `json:"to"`
		Collected  []world.Point `json:"collected"`
	}{p.ID, p.Name, p.ColorIndex, p.Score(), p.Element(), p.Electrons(), p.Look(), p.Bot, from, to, collected}, points...)
}

// MoveBlock 은 정사각형 화면에서 블록을 민다.
func (s *Service) MoveBlock(p *player.Player, block world.Point, d Direction) (MoveResponse, error) {
	return s.MoveBlockOnScreen(p, block, d, 1)
}

// MoveBlockOnScreen 은 가로/세로 비율이 aspect 인 화면에 보이는 블록을 민다.
func (s *Service) MoveBlockOnScreen(p *player.Player, block world.Point, d Direction, aspect float64) (MoveResponse, error) {
	var out MoveResponse
	err := s.Queue.Run(func() error {
		if !p.Online() {
			return apperr.New(apperr.PlayerOffline)
		}
		cell := s.World.Get(block)
		if !s.World.InBounds(block) || cell.Type() != world.Color {
			return apperr.New(apperr.NotAColorBlock)
		}
		if !p.OnScreen(block, s.ViewRadius, aspect) {
			return apperr.New(apperr.BlockOutOfView)
		}
		if !s.Events.CanMoveBlock(p, block) {
			return apperr.New(apperr.EventBlock)
		}
		today := s.PlayerSvc.Today()
		if p.ColorMovesLeft(today, s.DailyMoves) <= 0 {
			return apperr.New(apperr.DailyLimitReached)
		}

		r := SlideBlock(board{s, nil, d}, block, d, cell.Value())
		if !r.Moved() {
			// 꼼짝도 안 하면 횟수를 쓰지 않는다
			out = MoveResponse{From: block, To: block, Collected: []world.Point{}, ChangedCells: []CellChange{},
				Me: s.PlayerSvc.ToMyResponse(p, nil), EventID: s.Broadcaster.LastEventID()}
			return nil
		}
		p.UseColorMove(today)
		s.Events.CountBlockMove(p)

		if r.Scored {
			changed, points, eventID := s.score(p, block, r.End, cell.Value())
			out = MoveResponse{From: block, To: r.End, Collected: []world.Point{}, ChangedCells: changed,
				Scored: points, Me: s.PlayerSvc.ToMyResponse(p, nil), EventID: eventID}
			return nil
		}

		s.World.Set(block, cell.WithoutBlock())
		s.World.Set(r.End, s.World.Get(r.End).WithBlock(cell.Value()))
		for _, other := range s.Players.All() {
			other.MoveGlow(block, r.End)
		}
		changed := []CellChange{s.change(block), s.change(r.End)}
		eventID := s.Broadcaster.Publish(realtime.BlockMoved, struct {
			By   string      `json:"by"`
			From world.Point `json:"from"`
			To   world.Point `json:"to"`
			Cell int         `json:"cell"` // 도착한 칸
			Left int         `json:"left"` // 블록이 떠난 칸
		}{p.ID, block, r.End, changed[1].Cell, changed[0].Cell}, block, r.End).ID
		changed = append(changed, s.applyHit(r.Hit)...)

		out = MoveResponse{From: block, To: r.End, Collected: []world.Point{}, ChangedCells: changed,
			Me: s.PlayerSvc.ToMyResponse(p, nil), EventID: eventID}
		return nil
	})
	return out, err
}

// trapped 는 사방이 벽이나 블록으로 막혀 스스로는 나갈 수 없는 칸인지다. 다른 플레이어가 막은 것은 세지 않는다.
func (s *Service) trapped(pt world.Point) bool {
	for _, d := range directions {
		next := pt.Offset(d.DX, d.DY)
		if s.World.InBounds(next) && !s.World.TypeAt(next).Solid() {
			return false
		}
	}
	return true
}

// applyHit: 금 간 블록에 부딪히면 내구도가 1 줄고, 0이 되면 부서져 빈칸이 된다.
// 이미 붙어 있어 한 칸도 움직이지 못했다면 부딪힌 것이 아니므로 부르지 않는다.
func (s *Service) applyHit(hit *world.Point) []CellChange {
	if hit == nil || !s.World.InBounds(*hit) {
		return []CellChange{}
	}
	cell := s.World.Get(*hit)
	if cell.Type() != world.Cracked {
		return []CellChange{}
	}
	durability := cell.Value() - 1
	if durability <= 0 {
		s.World.Set(*hit, world.EmptyCell)
	} else {
		s.World.Set(*hit, world.NewCell(world.Cracked, durability))
	}
	c := s.change(*hit)
	s.Broadcaster.Publish(realtime.CellChanged, c, *hit)
	return []CellChange{c}
}

func (s *Service) change(p world.Point) CellChange {
	return CellChange{X: p.X, Y: p.Y, Cell: int(s.World.Get(p))}
}

type board struct {
	s *Service
	// mover 는 움직이는 플레이어다. 블록을 움직일 때는 nil 이다.
	mover *player.Player
	d     Direction
}

func (b board) Solid(p world.Point) bool {
	return !b.s.World.InBounds(p) || b.s.World.TypeAt(p).Solid()
}

// Occupied 는 다른 플레이어가 있거나, 이벤트 구역의 테두리에 막히는 칸인지다.
func (b board) Occupied(p world.Point) bool {
	if b.s.Events.Fenced(b.mover, p.Offset(-b.d.DX, -b.d.DY), p) {
		return true
	}
	// 자기가 서 있던 칸은 막힌 것이 아니다. 여러 번 움직인 결과를 미리 볼 때 필요하다
	other, ok := b.s.Players.OnlineAt(p)
	return ok && other != b.mover
}

func (b board) HasCrystal(p world.Point) bool { return b.s.Crystals.Has(p) || b.s.Events.Reserved(p) }
func (b board) Goal(p world.Point) (int, bool) {
	c := b.s.World.Get(p)
	return c.Value(), c.Type() == world.Goal
}

func (s *Service) board() Board { return board{s: s} }
