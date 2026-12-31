package player

import "math"

// 입자의 첫 가격과, 살 때마다 곱해지는 값이다. 튜토리얼의 가격(프론트의 tutorial/shop.ts)도 여기에 맞춘다.
const (
	ProtonPrice    = 10
	NeutronPrice   = 5
	ParticleGrowth = 1.2
)

// neutrons 는 원자 번호 순서대로, 자연에 가장 많은 동위원소의 중성자 수다. 프론트의 game/atom.ts 와 값이 같아야 한다.
var neutrons = [...]int{0, 2, 4, 5, 6, 6, 7, 8, 10, 10, 12, 12, 14, 14, 16, 16, 18, 22, 20, 20}

const maxAtomicNumber = len(neutrons)

// GrownPrice 는 살 때마다 growth 배가 되는 상품을 이미 bought 개 샀을 때의 가격이다.
func GrownPrice(first int, growth float64, bought int) int {
	return int(math.Round(float64(first) * math.Pow(growth, float64(bought))))
}

// legacyElement 는 점수가 있던 때의 첫 규칙(5점부터 두 배씩, 점수만으로 업그레이드)에서의 원자 번호다.
func legacyElement(score int) int {
	n := 1
	for need := 5; n < maxAtomicNumber && score >= need; need *= 2 {
		n++
	}
	return n
}

// Recipe 는 다음 원소가 되는 핵융합의 조건이다. 양성자와 중성자는 모자란 만큼 상점에서 사서 채운다.
type Recipe struct {
	Protons, Neutrons int
}

// recipeFor 는 원자 번호 z 에서 z+1 이 되는 조건이다.
func recipeFor(z int) Recipe {
	// 칼륨처럼 중성자가 앞 원소보다 적은 원소는 양성자만 있으면 된다
	return Recipe{Protons: 1, Neutrons: max(0, neutrons[z]-neutrons[z-1])}
}

// NextFusion 은 마지막 원소면 false 다.
func (p *Player) NextFusion() (Recipe, bool) {
	z := p.Element()
	if z >= maxAtomicNumber {
		return Recipe{}, false
	}
	return recipeFor(z), true
}

// Element 는 지금 원소의 원자 번호다. 중성 원자가 가질 수 있는 전자 수와 같다.
func (p *Player) Element() int { return max(1, p.element) }

// RestoreElement 는 DB 에서 불러올 때 쓴다. 저장할 변경으로 치지 않는다.
func (p *Player) RestoreElement(n int) { p.element = n }

// BackfillElement 는 점수만으로 업그레이드되던 때 저장된 플레이어의 원소를 그대로 이어 준다.
func (p *Player) BackfillElement(score int) {
	p.element = legacyElement(score)
	p.dirty = true
}

func (p *Player) Protons() int  { return p.items.Protons }
func (p *Player) Neutrons() int { return p.items.Neutrons }

// ProtonsBought 와 NeutronsBought 는 지금 원소가 되기까지 핵융합에 쓴 것과 가지고 있는 것을 더한 수다.
func (p *Player) ProtonsBought() int {
	n := p.items.Protons
	for z := 1; z < p.Element(); z++ {
		n += recipeFor(z).Protons
	}
	return n
}

func (p *Player) NeutronsBought() int {
	n := p.items.Neutrons
	for z := 1; z < p.Element(); z++ {
		n += recipeFor(z).Neutrons
	}
	return n
}

// FusionCost 는 다음 핵융합에 드는 입자의 값(total)과, 그중 이미 산 입자의 값(paid)이다. 마지막 원소면 둘 다 0 이다.
func (p *Player) FusionCost() (paid, total int) {
	r, _ := p.NextFusion()
	add := func(first, held, before, need int) {
		for i := range need {
			price := GrownPrice(first, ParticleGrowth, before+i)
			total += price
			if i < held {
				paid += price
			}
		}
	}
	add(ProtonPrice, p.Protons(), p.ProtonsBought()-p.Protons(), r.Protons)
	add(NeutronPrice, p.Neutrons(), p.NeutronsBought()-p.Neutrons(), r.Neutrons)
	return paid, total
}

func (p *Player) AddProton() {
	p.items.Protons++
	p.dirty = true
}

func (p *Player) AddNeutron() {
	p.items.Neutrons++
	p.dirty = true
}

// Fuse 는 필요한 입자가 다 있으면 써서 다음 원소가 된다.
func (p *Player) Fuse() bool {
	r, ok := p.NextFusion()
	if !ok || p.items.Protons < r.Protons || p.items.Neutrons < r.Neutrons {
		return false
	}
	p.items.Protons -= r.Protons
	p.items.Neutrons -= r.Neutrons
	p.element = p.Element() + 1
	p.dirty = true
	p.Unlock(FusionID(p.element))
	return true
}
