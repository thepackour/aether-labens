package event

import (
	"cmp"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// 일일 횟수 베팅: 오늘 남은 블록 이동 횟수를 걸고, 목표 칸에 먼저 멈춘 사람이 모두 가진다.
// 횟수는 경주가 시작될 때 빼고, 아무도 멈추지 못하면 돌려준다.
const (
	bettingTime = 15 * time.Second
	raceTime    = time.Minute
	maxStake    = 5
	minBettors  = 2
)

func betterBet(a, b Entry) int {
	return cmp.Or(cmpBool(b.Done, a.Done), cmp.Compare(b.Stake, a.Stake))
}

func (s *Service) startBet() bool {
	// 목표 칸은 경주가 시작될 때 정하지만, 정할 수 없는 구역이면 미리 다른 이벤트로 바꾼다
	if !s.placeTargets(1, s.participants()) {
		return false
	}
	s.now.targets = nil
	s.now.phase = Betting
	return true
}

// Bet 은 거는 횟수를 정한다. 거는 시간 동안 몇 번이든 바꿀 수 있고, 0 이면 걸지 않는다.
func (s *Service) Bet(p *player.Player, stake int) error {
	return s.Queue.Run(func() error {
		e := s.now
		if e == nil || e.phase != Betting || e.entry(p.ID) == nil {
			return apperr.New(apperr.BettingClosed)
		}
		if stake < 0 || stake > maxStake {
			return apperr.New(apperr.InvalidInput)
		}
		if stake > s.movesLeft(p) {
			return apperr.New(apperr.NotEnoughMoves)
		}
		e.entry(p.ID).Stake = stake
		s.publish()
		return nil
	})
}

func (s *Service) movesLeft(p *player.Player) int {
	return p.ColorMovesLeft(s.PlayerSvc.Today(), s.PlayerSvc.DailyMoves)
}

// startRace 는 건 횟수를 거두고 목표 칸을 연다. 건 사람이 모자라면 취소한다.
func (s *Service) startRace(now time.Time) {
	var bettors []*player.Player
	for _, x := range s.now.entries {
		p, ok := s.Players.ByID(x.ID)
		if !ok || !p.Online() || s.movesLeft(p) < x.Stake {
			x.Stake = 0 // 거는 동안 나갔거나 횟수를 써 버렸다
		}
		if x.Stake > 0 {
			bettors = append(bettors, p)
		}
	}
	if len(bettors) < minBettors || !s.placeTargets(1, bettors) {
		s.cancel()
		return
	}
	for _, p := range bettors {
		p.AddColorMoves(s.PlayerSvc.Today(), -s.now.entry(p.ID).Stake)
	}
	s.enter(Running, now, s.now.kind.duration)
	s.publish()
}

func (s *Service) movedBet(p *player.Player) *world.Point {
	if p.Position() != s.now.targets[0] {
		return nil
	}
	if x := s.now.entry(p.ID); x != nil && x.Stake > 0 {
		x.Done = true
		s.finish(Ended)
		return nil
	}
	return s.awayFromTarget() // 걸지 않은 사람이 목표 칸을 막지 못하게 한다
}

func (s *Service) finishBet() {
	pot := 0
	var winner *Entry
	for _, x := range s.now.entries {
		pot += x.Stake
		if x.Done {
			winner = x
		}
	}
	for _, x := range s.now.entries {
		n := x.Stake // 아무도 멈추지 못했으면 저마다 돌려받는다
		if winner == x {
			n = pot
		} else if winner != nil {
			n = 0
		}
		if p, ok := s.Players.ByID(x.ID); ok && n > 0 {
			p.AddColorMoves(s.PlayerSvc.Today(), n)
			x.Reward = n
		}
	}
}
