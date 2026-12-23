package player

import (
	"math"
	"slices"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	// zoomPerElectron 은 전자 하나가 늘려 주는 카메라 반경(칸)이다.
	zoomPerElectron = 0.35
	// maxAspect 는 화면의 긴 쪽이 짧은 쪽의 몇 배까지 보인다고 인정할지다. 비율은 클라이언트가 보내므로 한계를 둔다.
	maxAspect = 2.5
	// XRayPerDay 는 X선 에너지를 하루에 쓸 수 있는 횟수다.
	XRayPerDay = 2
	// UltravioletEnergy 는 자외선 에너지의 상품 이름이다. 빛나던 블록을 남이 넣으면 하나 돌려준다.
	UltravioletEnergy = "ultraviolet"
	VisibleEnergy     = "visible"
	XRayEnergy        = "xray"
	GammaEnergy       = "gamma"
)

// Items 는 상점에서 산 것들이다. DB 에는 JSON 한 칸으로 저장한다.
type Items struct {
	Electrons    int            `json:"electrons,omitempty"`
	Protons      int            `json:"protons,omitempty"` // 다음 핵융합에 쓸 입자
	Neutrons     int            `json:"neutrons,omitempty"`
	ExtraMoves   int            `json:"extraMoves,omitempty"`  // 감마선으로 늘린 일일 블록 이동 횟수
	Energy       map[string]int `json:"energy,omitempty"`      // 아직 쓰지 않은 에너지 개수
	Glowing      []world.Point  `json:"glowing,omitempty"`     // 자외선으로 빛나는 색상 블록 위치
	ThermalUntil time.Time      `json:"thermalUntil,omitzero"` // 적외선 열화상이 끝나는 때
	Look         Look           `json:"look,omitzero"`
	XRayUsed     int            `json:"xrayUsed,omitempty"`
	XRayDate     string         `json:"xrayDate,omitempty"` // 게임 시간대 기준 날짜
	FundedAt     int            `json:"fundedAt,omitempty"` // 마지막으로 맵 확장에 보탰을 때의 맵 청크 수
}

// Clone 은 큐 밖에서 읽을 사본이다.
func (i Items) Clone() Items {
	i.Glowing = slices.Clone(i.Glowing)
	energy := make(map[string]int, len(i.Energy))
	for k, v := range i.Energy {
		energy[k] = v
	}
	i.Energy = energy
	return i
}

func (p *Player) Items() Items { return p.items.Clone() }

// RestoreItems 는 DB 에서 불러올 때 쓴다. 저장할 변경으로 치지 않는다.
func (p *Player) RestoreItems(i Items) { p.items = i }

func (p *Player) Look() Look { return p.items.Look }

func (p *Player) SetLook(l Look) {
	p.items.Look = l
	p.dirty = true
}

func (p *Player) Electrons() int { return p.items.Electrons }

func (p *Player) AddElectron() {
	p.items.Electrons++
	p.dirty = true
}

func (p *Player) ExtraMoves() int { return p.items.ExtraMoves }

func (p *Player) AddExtraMove() {
	p.items.ExtraMoves++
	p.recordEnergy(GammaEnergy)
	p.dirty = true
}

func (p *Player) Energy(id string) int { return p.items.Energy[id] }

func (p *Player) AddEnergy(id string, n int) {
	if p.items.Energy == nil {
		p.items.Energy = map[string]int{}
	}
	p.items.Energy[id] += n
	if n > 0 {
		p.recordEnergy(id)
	}
	if p.items.Energy[id] <= 0 {
		delete(p.items.Energy, id)
	}
	p.dirty = true
}

// ViewRadius 는 전자를 산 만큼 넓어진 카메라 반경이다.
func (p *Player) ViewRadius(base int) float64 {
	return float64(base) + zoomPerElectron*float64(p.items.Electrons)
}

// OnScreen 은 가로/세로 비율이 aspect 인 화면에 조금이라도 보이는 칸인지다.
// 카메라 반경은 화면의 짧은 쪽 기준이라, 긴 쪽으로는 비율만큼 더 보인다. 비율을 모르면(0) 정사각형으로 본다.
// 프론트의 game/screenView.ts 와 같은 계산이다.
func (p *Player) OnScreen(pt world.Point, base int, aspect float64) bool {
	if aspect <= 0 {
		aspect = 1
	}
	aspect = min(maxAspect, max(1/maxAspect, aspect))
	me, half := p.Position(), p.ViewRadius(base)+0.5
	dx, dy := math.Abs(float64(pt.X-me.X)), math.Abs(float64(pt.Y-me.Y))
	return dx < half*max(1, aspect)+0.5 && dy < half*max(1, 1/aspect)+0.5
}

// InView 는 화면 비율과 상관없이 카메라 반경 안에 있는 칸인지다.
func (p *Player) InView(pt world.Point, base int) bool {
	me, r := p.Position(), p.ViewRadius(base)
	dx, dy := float64(pt.X-me.X), float64(pt.Y-me.Y)
	return max(dx, -dx) <= r && max(dy, -dy) <= r
}

// RefillColorMoves 는 오늘 남은 블록 이동 횟수를 최대치 안에서 n 회 채운다. 이미 가득이면 false 다.
func (p *Player) RefillColorMoves(today time.Time, n int) bool {
	if !sameDay(p.ColorMovesDate, today) || p.ColorMovesUsed == 0 {
		return false
	}
	p.ColorMovesUsed = max(0, p.ColorMovesUsed-n)
	p.dirty = true
	return true
}

// ExtendThermal 은 열화상을 d 만큼 켠다. 켜져 있으면 남은 시간에 더한다.
func (p *Player) ExtendThermal(now time.Time, d time.Duration) {
	start := now.UTC()
	if p.items.ThermalUntil.After(start) {
		start = p.items.ThermalUntil
	}
	p.items.ThermalUntil = start.Add(d)
	p.dirty = true
}

func (p *Player) ThermalLeft(now time.Time) time.Duration {
	return max(0, p.items.ThermalUntil.Sub(now))
}

func (p *Player) XRayLeft(today time.Time) int {
	if p.items.XRayDate != today.Format(time.DateOnly) {
		return XRayPerDay
	}
	return max(0, XRayPerDay-p.items.XRayUsed)
}

func (p *Player) UseXRay(today time.Time) {
	if d := today.Format(time.DateOnly); p.items.XRayDate != d {
		p.items.XRayDate, p.items.XRayUsed = d, 0
	}
	p.items.XRayUsed++
	p.dirty = true
}

// FundedAt 이 지금 맵의 청크 수와 같으면 이번 확장에 이미 보탠 것이다.
func (p *Player) FundedAt() int { return p.items.FundedAt }

func (p *Player) SetFundedAt(chunks int) {
	p.items.FundedAt = chunks
	p.dirty = true
}

func (p *Player) IsGlowing(pt world.Point) bool { return slices.Contains(p.items.Glowing, pt) }

func (p *Player) AddGlow(pt world.Point) {
	p.items.Glowing = append(p.items.Glowing, pt)
	p.dirty = true
}

// MoveGlow 는 빛나던 블록이 옮겨졌을 때 표시도 따라가게 한다.
func (p *Player) MoveGlow(from, to world.Point) {
	if i := slices.Index(p.items.Glowing, from); i >= 0 {
		p.items.Glowing[i] = to
		p.dirty = true
	}
}

// TakeGlow 는 그 칸의 빛을 지우고, 빛나고 있었는지 돌려준다.
func (p *Player) TakeGlow(pt world.Point) bool {
	i := slices.Index(p.items.Glowing, pt)
	if i < 0 {
		return false
	}
	p.items.Glowing = slices.Delete(p.items.Glowing, i, i+1)
	p.dirty = true
	return true
}
