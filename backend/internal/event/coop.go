package event

import (
	"time"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// 협동: 발판 여러 개에 참가자들이 동시에 멈춰 있어야 한다. 발판이 늘 둘 이상이라 혼자서는 풀 수 없다.
// 성공하면 모두가 보상을 받고 새 발판이 나온다.
const (
	coopTime   = 90 * time.Second
	coopRounds = 5
	coopReward = 8 // 성공할 때마다 참가자 한 명이 받는 결정
	minPads    = 2
	maxPads    = 4
)

func (s *Service) startCoop() bool {
	players := s.participants()
	return len(players) >= minPads && s.placeTargets(min(len(players), maxPads), players)
}

func (s *Service) heldCount() int {
	n := 0
	for _, pt := range s.now.targets {
		if s.holds(pt) {
			n++
		}
	}
	return n
}

func (s *Service) movedCoop(*player.Player) *world.Point {
	e := s.now
	held := s.heldCount()
	if held == len(e.targets) {
		e.round++
		for _, p := range s.participants() {
			s.reward(e.entry(p.ID), coopReward)
		}
		if e.round >= coopRounds || !s.startCoop() {
			s.finish(Ended)
			return nil
		}
		held = 0
	} else if held == e.held {
		return nil
	}
	e.held = held
	s.publish()
	return nil
}

// tickCoop 은 참가자가 나가서 발판보다 적게 남으면 발판을 줄인다. 혼자 남으면 끝낸다.
func (s *Service) tickCoop() {
	e := s.now
	if len(s.participants()) < len(e.targets) {
		if !s.startCoop() {
			s.finish(Ended)
			return
		}
		e.held = 0
		s.publish()
	}
}
