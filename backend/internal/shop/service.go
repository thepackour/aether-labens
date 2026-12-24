package shop

import (
	"math/rand/v2"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/event"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// radioRefill 은 전파 에너지 하나가 채워 주는 블록 이동 횟수다.
const radioRefill = 5

// thermalTime 은 적외선 에너지 하나로 열화상이 켜져 있는 시간이다. 멈출 자리 계산은 프론트가 한다.
const thermalTime = time.Minute

// Offer 는 이 플레이어에게 보이는 상품 하나다.
type Offer struct {
	ID     string `json:"id"`
	Price  int    `json:"price"` // 다음에 살 때의 가격
	Owned  int    `json:"owned"`
	Max    *int   `json:"max"` // 지금 가질 수 있는 최대 개수. 없으면 제한이 없다
	OnSale bool   `json:"onSale"`
}

type Response struct {
	Offers    []Offer           `json:"offers"`
	Expansion Expansion         `json:"expansion"`
	Me        player.MyResponse `json:"me"`
}

type UseResponse struct {
	Me        player.MyResponse `json:"me"`
	From      world.Point       `json:"from"` // X선으로 옮기기 전 자리
	Collected []world.Point     `json:"collected"`
}

// Service 의 모든 일은 명령 큐에서 처리해, 동시에 여러 번 눌러도 재화가 모자란 채로 사지 못한다.
type Service struct {
	World       *world.World
	Crystals    *crystal.Field
	Events      *event.Service
	Players     *player.Repository
	PlayerSvc   *player.Service
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster
	ViewRadius  int

	CrystalSvc *crystal.Service
	WorldSeed  int64
	// ExpansionNeedsGoogle 이면 구글 계정을 연결한 사람만 암흑 에너지를 살 수 있다.
	ExpansionNeedsGoogle bool
}

func (s *Service) List(p *player.Player) (Response, error) {
	var out Response
	err := s.Queue.Run(func() error {
		out = s.response(p)
		return nil
	})
	return out, err
}

func (s *Service) Buy(p *player.Player, id string) (Response, error) {
	var out Response
	err := s.Queue.Run(func() error {
		if id == DarkEnergy {
			if err := s.fund(p); err != nil {
				return err
			}
			out = s.response(p)
			return nil
		}
		item, ok := find(id)
		if !ok {
			return apperr.New(apperr.InvalidInput)
		}
		if !item.onSale {
			return apperr.New(apperr.NotOnSale)
		}
		if limit := maxOwned(p, id); limit != nil && owned(p, id) >= *limit {
			if id == Electron {
				return apperr.New(apperr.ElectronLimit)
			}
			return apperr.New(apperr.FusionParticleLimit)
		}
		price := item.priceAt(bought(p, id))
		if p.Crystals < price {
			return apperr.New(apperr.NotEnoughCrystals)
		}
		p.AddCrystals(-price)
		p.Unlock(player.EtherMerch)
		switch id {
		case Electron:
			p.AddElectron()
			p.Unlock(player.Stabilization)
			s.Broadcaster.Publish(realtime.PlayerUpdated, player.ToResponse(p), p.Position())
		case Proton:
			p.AddProton()
		case Neutron:
			p.AddNeutron()
		case Gamma:
			p.AddExtraMove()
		default:
			p.AddEnergy(id, 1)
		}
		out = s.response(p)
		return nil
	})
	return out, err
}

// Fuse 는 산 양성자와 중성자로 핵융합해 다음 원소가 된다.
func (s *Service) Fuse(p *player.Player) (Response, error) {
	var out Response
	err := s.Queue.Run(func() error {
		if !p.Fuse() {
			return apperr.New(apperr.FusionNotReady)
		}
		s.Broadcaster.Publish(realtime.PlayerUpdated, player.ToResponse(p), p.Position())
		out = s.response(p)
		return nil
	})
	return out, err
}

// Restyle 은 가시광선 에너지를 써서 캐릭터 모습을 바꾼다.
func (s *Service) Restyle(p *player.Player, look player.Look) (player.MyResponse, error) {
	var out player.MyResponse
	err := s.Queue.Run(func() error {
		if !look.Valid() {
			return apperr.New(apperr.InvalidInput)
		}
		cost := p.Look().Cost(look)
		if p.Energy(Visible) < cost {
			return apperr.New(apperr.EnergyNotOwned)
		}
		if cost > 0 {
			p.AddEnergy(Visible, -cost)
			p.Unlock(player.Excited)
		}
		p.SetLook(look)
		s.Broadcaster.Publish(realtime.PlayerUpdated, player.ToResponse(p), p.Position())
		out = s.PlayerSvc.ToMyResponse(p, nil)
		return nil
	})
	return out, err
}

// Use 는 가진 에너지 하나를 쓴다. 효과를 낼 수 없으면 에너지를 쓰지 않고 오류를 돌려준다.
// target 은 X선으로 갈 칸이고, 정사각형 화면에 보이는 칸이어야 한다.
func (s *Service) Use(p *player.Player, id string, target *world.Point) (UseResponse, error) {
	return s.UseOnScreen(p, id, target, 1)
}

// UseOnScreen 은 가로/세로 비율이 aspect 인 화면에서 에너지를 쓴다.
func (s *Service) UseOnScreen(p *player.Player, id string, target *world.Point, aspect float64) (UseResponse, error) {
	var out UseResponse
	err := s.Queue.Run(func() error {
		if !p.Online() {
			return apperr.New(apperr.PlayerOffline)
		}
		if p.Energy(id) <= 0 {
			return apperr.New(apperr.EnergyNotOwned)
		}
		out = UseResponse{From: p.Position(), Collected: []world.Point{}}
		var err error
		switch id {
		case Radio:
			if !p.RefillColorMoves(s.PlayerSvc.Today(), radioRefill) {
				err = apperr.New(apperr.MovesAlreadyFull)
			}
		case Microwave:
			// 아무도 모이지 않아 취소되면 에너지를 돌려준다
			err = s.Events.Open(p.Position(), func() { p.AddEnergy(Microwave, 1) })
		case Infrared:
			p.ExtendThermal(time.Now(), thermalTime)
		case Ultraviolet:
			err = s.glowRandomBlock(p)
		case XRay:
			out.Collected, err = s.teleport(p, target, aspect)
		default:
			err = apperr.New(apperr.InvalidInput)
		}
		if err != nil {
			return err
		}
		p.AddEnergy(id, -1)
		out.Me = s.PlayerSvc.ToMyResponse(p, nil)
		return nil
	})
	return out, err
}

// glowRandomBlock 은 화면 안의 색상 블록 하나를 골라 빛나게 한다.
func (s *Service) glowRandomBlock(p *player.Player) error {
	me, r := p.Position(), int(p.ViewRadius(s.ViewRadius))
	var blocks []world.Point
	for y := me.Y - r; y <= me.Y+r; y++ {
		for x := me.X - r; x <= me.X+r; x++ {
			pt := world.Point{X: x, Y: y}
			if s.World.TypeAt(pt) == world.Color && !p.IsGlowing(pt) {
				blocks = append(blocks, pt)
			}
		}
	}
	if len(blocks) == 0 {
		return apperr.New(apperr.NoBlockNearby)
	}
	p.AddGlow(blocks[rand.IntN(len(blocks))])
	return nil
}

func (s *Service) teleport(p *player.Player, target *world.Point, aspect float64) ([]world.Point, error) {
	if target == nil {
		return nil, apperr.New(apperr.InvalidInput)
	}
	today := s.PlayerSvc.Today()
	if p.XRayLeft(today) <= 0 {
		return nil, apperr.New(apperr.XRayLimit)
	}
	to := *target
	if !p.OnScreen(to, s.ViewRadius, aspect) {
		return nil, apperr.New(apperr.TargetOutOfView)
	}
	if _, taken := s.Players.OnlineAt(to); taken || s.World.TypeAt(to).Solid() {
		return nil, apperr.New(apperr.TargetBlocked)
	}
	if !s.Events.CanXRay(p) {
		return nil, apperr.New(apperr.EventNoXRay)
	}
	if s.Events.Fenced(p, p.Position(), to) {
		return nil, apperr.New(apperr.EventFence)
	}
	collected := []world.Point{}
	if s.Crystals.Take(to) {
		collected = append(collected, to)
	}
	collected = append(collected, s.Events.Collect(p, to)...)
	p.CollectCrystals(len(collected))
	p.UseXRay(today)
	p.Unlock(player.QuantumLeap)
	s.PlayerSvc.Relocate(p, to, collected)
	return collected, nil
}

func (s *Service) response(p *player.Player) Response {
	offers := make([]Offer, 0, len(catalog))
	for _, item := range catalog {
		offers = append(offers, Offer{ID: item.id, Price: item.priceAt(bought(p, item.id)), Owned: owned(p, item.id),
			Max: maxOwned(p, item.id), OnSale: item.onSale})
	}
	return Response{Offers: offers, Expansion: s.expansion(p), Me: s.PlayerSvc.ToMyResponse(p, nil)}
}

func owned(p *player.Player, id string) int {
	switch id {
	case Proton:
		return p.Protons()
	case Neutron:
		return p.Neutrons()
	case Electron:
		return p.Electrons()
	case Gamma:
		return p.ExtraMoves()
	default:
		return p.Energy(id)
	}
}

// bought 는 가격을 올리는 데 쓰는, 지금까지 산 개수다. 양성자와 중성자는 핵융합에 쓴 것도 센다.
func bought(p *player.Player, id string) int {
	switch id {
	case Proton:
		return p.ProtonsBought()
	case Neutron:
		return p.NeutronsBought()
	default:
		return owned(p, id)
	}
}

// maxOwned: 전자는 지금 원소의 원자 번호까지, 양성자와 중성자는 다음 핵융합에 필요한 만큼만 가질 수 있다.
func maxOwned(p *player.Player, id string) *int {
	recipe, _ := p.NextFusion()
	var n int
	switch id {
	case Proton:
		n = recipe.Protons
	case Neutron:
		n = recipe.Neutrons
	case Electron:
		n = p.Element()
	default:
		return nil
	}
	return &n
}
