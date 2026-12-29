package event

import (
	"cmp"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// 일일 횟수 베팅: 오늘 남은 블록 이동 횟수와 에테르 결정을 걸고, 목표 칸에 먼저 멈춘 사람이 나머지 사람에게서 자기가 건 만큼씩 가져간다.
// 건 것은 경주가 시작될 때 빼고, 아무도 멈추지 못하면 돌려준다.
const (
	bettingTime = 15 * time.Second
	raceTime    = time.Minute
	maxStake    = 5
	// 결정은 crystalUnit 개씩 건다
	crystalUnit     = 10
	maxCrystalStake = 50
	minBettors      = 2
)

func betterBet(a, b Entry) int {
	return cmp.Or(cmpBool(b.Done, a.Done), cmp.Compare(b.Stake, a.Stake), cmp.Compare(b.CrystalStake, a.CrystalStake))
}

func (e *Entry) bettor() bool { return e.Stake > 0 || e.CrystalStake > 0 }

func (s *Service) startBet() bool {
	// 목표 칸은 경주가 시작될 때 정하지만, 정할 수 없는 구역이면 미리 다른 이벤트로 바꾼다
	if !s.placeTargets(1, s.participants()) {
		return false
	}
	s.now.targets = nil
	s.now.phase = Betting
	return true
}

// Bet 은 거는 블록 이동 횟수와 결정 수를 정한다. 거는 시간 동안 몇 번이든 바꿀 수 있고, 둘 다 0 이면 걸지 않는다.
func (s *Service) Bet(p *player.Player, stake, crystals int) error {
	return s.Queue.Run(func() error {
		e := s.now
		if e == nil || e.phase != Betting || e.entry(p.ID) == nil {
			return apperr.New(apperr.BettingClosed)
		}
		if stake < 0 || stake > maxStake || crystals < 0 || crystals > maxCrystalStake || crystals%crystalUnit != 0 {
			return apperr.New(apperr.InvalidInput)
		}
		if stake > s.movesLeft(p) {
			return apperr.New(apperr.NotEnoughMoves)
		}
		if crystals > p.Crystals {
			return apperr.New(apperr.NotEnoughCrystals)
		}
		x := e.entry(p.ID)
		x.Stake, x.CrystalStake = stake, crystals
		s.publish()
		return nil
	})
}

func (s *Service) movesLeft(p *player.Player) int {
	return p.ColorMovesLeft(s.PlayerSvc.Today(), s.PlayerSvc.DailyMoves)
}

// startRace 는 건 것을 거두고 목표 칸을 연다. 건 사람이 모자라면 취소한다.
func (s *Service) startRace(now time.Time) {
	var bettors []*player.Player
	for _, x := range s.now.entries {
		p, ok := s.Players.ByID(x.ID)
		// 거는 동안 나갔거나 써 버렸으면 걸지 않은 것으로 친다
		if !ok || !p.Online() || s.movesLeft(p) < x.Stake {
			x.Stake = 0
		}
		if !ok || !p.Online() || p.Crystals < x.CrystalStake {
			x.CrystalStake = 0
		}
		if x.bettor() {
			bettors = append(bettors, p)
		}
	}
	if len(bettors) < minBettors || !s.placeTargets(1, bettors) {
		s.cancel()
		return
	}
	for _, p := range bettors {
		x := s.now.entry(p.ID)
		p.AddColorMoves(s.PlayerSvc.Today(), -x.Stake)
		p.AddCrystals(-x.CrystalStake)
	}
	s.enter(Running, now, s.now.kind.duration)
	s.publish()
}

func (s *Service) movedBet(p *player.Player) *world.Point {
	if p.Position() != s.now.targets[0] {
		return nil
	}
	if x := s.now.entry(p.ID); x != nil && x.bettor() {
		x.Done = true
		s.finish(Ended)
		return nil
	}
	return s.awayFromTarget() // 걸지 않은 사람이 목표 칸을 막지 못하게 한다
}

func (s *Service) finishBet() {
	var winner *Entry
	for _, x := range s.now.entries {
		if x.Done {
			winner = x
		}
	}
	for _, x := range s.now.entries {
		if winner != nil && x != winner {
			moves, crystals := winnings(winner, x)
			winner.MoveReward += moves
			winner.Reward += crystals
			x.MoveReward, x.Reward = -moves, -crystals
		}
	}
	// 건 것은 저마다 돌려받고, 거기에 따거나 잃은 만큼을 더한다. 플레이어끼리 주고받은 재화라 누적 개수에는 세지 않는다
	for _, x := range s.now.entries {
		if p, ok := s.Players.ByID(x.ID); ok {
			p.AddColorMoves(s.PlayerSvc.Today(), x.Stake+x.MoveReward)
			p.AddCrystals(x.CrystalStake + x.Reward)
		}
	}
}

// winnings 는 이긴 사람이 진 사람에게서 가져가는 양이다. 자기가 건 만큼까지만 가져가므로, 많이 걸수록 많이 딴다.
// 서로 다른 것을 걸었으면 블록 이동 1회를 결정 crystalUnit 개로 친다.
func winnings(winner, loser *Entry) (moves, crystals int) {
	moves = min(winner.Stake, loser.Stake)
	units := min(winner.CrystalStake, loser.CrystalStake) / crystalUnit
	left := winner.Stake + winner.CrystalStake/crystalUnit - moves - units
	extra := min(left, loser.Stake-moves)
	moves += extra
	units += min(left-extra, loser.CrystalStake/crystalUnit-units)
	return moves, units * crystalUnit
}
