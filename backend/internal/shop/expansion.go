package shop

import (
	"math"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
)

// DarkEnergy 는 모두가 하나씩 보태 맵을 넓히는 상품이다. 가지지 않고 사는 즉시 모금함에 들어간다.
const DarkEnergy = "darkenergy"

const (
	// darkEnergyPrice 는 처음 크기(baseChunks)일 때의 가격이다. 맵 넓이에 비례해 오른다.
	darkEnergyPrice = 20
	// firstGoal 은 첫 확장에 필요한 사람 수다. 한 번 넓어질 때마다 한 명씩 늘고 maxGoal 에서 멈춘다.
	firstGoal = 3
	maxGoal   = 10

	baseSide   = 3 // 처음 맵의 한 변(청크)
	baseChunks = baseSide * baseSide
)

// Expansion 은 맵 확장 모금함의 상태다.
type Expansion struct {
	Price  int  `json:"price"`
	Funded int  `json:"funded"`
	Goal   int  `json:"goal"`
	Joined bool `json:"joined"` // 이번 확장에 이미 보탰는지
	// NeedsGoogle 이면 구글 계정을 연결해야 살 수 있다.
	NeedsGoogle      bool `json:"needsGoogle"`
	WidthChunks      int  `json:"widthChunks"`
	HeightChunks     int  `json:"heightChunks"`
	NextWidthChunks  int  `json:"nextWidthChunks"`
	NextHeightChunks int  `json:"nextHeightChunks"`
}

func expansionPrice(chunks int) int {
	return int(math.Round(darkEnergyPrice * float64(chunks) / baseChunks))
}

func expansionGoal(widthChunks, heightChunks int) int {
	return min(maxGoal, firstGoal+max(0, widthChunks+heightChunks-2*baseSide))
}

// expansion 은 큐 안에서 부른다. 누가 보탰는지는 플레이어마다 "보탰을 때의 맵 크기"로 기억해서,
// 맵이 넓어지면 따로 지우지 않아도 모금함이 비고 모두 다시 살 수 있다.
func (s *Service) expansion(p *player.Player) Expansion {
	w, h := s.World.WidthChunks(), s.World.HeightChunks()
	e := Expansion{Price: expansionPrice(w * h), Goal: expansionGoal(w, h), Joined: p.FundedAt() == w*h,
		NeedsGoogle: s.ExpansionNeedsGoogle && p.GoogleSub == "", WidthChunks: w, HeightChunks: h}
	e.NextWidthChunks, e.NextHeightChunks = s.World.NextSize()
	for _, other := range s.Players.All() {
		if other.FundedAt() == w*h {
			e.Funded++
		}
	}
	return e
}

// fund 는 암흑 에너지를 하나 사서 보탠다. 목표가 차면 그 자리에서 맵이 넓어진다. 큐 안에서 부른다.
func (s *Service) fund(p *player.Player) error {
	e := s.expansion(p)
	switch {
	case e.NeedsGoogle:
		return apperr.New(apperr.GoogleRequired)
	case e.Joined:
		return apperr.New(apperr.AlreadyFunded)
	case p.Crystals < e.Price:
		return apperr.New(apperr.NotEnoughCrystals)
	}
	p.AddCrystals(-e.Price)
	p.Unlock(player.EtherMerch)
	p.Unlock(player.Expanding)
	p.SetFundedAt(e.WidthChunks * e.HeightChunks)
	if e.Funded+1 < e.Goal {
		return nil
	}
	region := s.World.Expand(s.WorldSeed)
	s.CrystalSvc.Scatter(region)
	s.Broadcaster.Publish(realtime.WorldExpanded, struct {
		WidthChunks  int `json:"widthChunks"`
		HeightChunks int `json:"heightChunks"`
	}{s.World.WidthChunks(), s.World.HeightChunks()})
	return nil
}
