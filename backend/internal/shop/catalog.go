// Package shop 은 상점의 상품·가격과 산 에너지의 효과를 맡는다.
package shop

import (
	"math"

	"github.com/thepackour/aether-labens/backend/internal/player"
)

// 상품 이름은 프론트의 shop/items.ts 와 맞춘다.
const (
	Proton      = "proton"
	Neutron     = "neutron"
	Electron    = "electron"
	Radio       = "radio"
	Microwave   = "microwave"
	Infrared    = "infrared"
	Visible     = player.VisibleEnergy
	Ultraviolet = player.UltravioletEnergy
	XRay        = player.XRayEnergy
	Gamma       = player.GammaEnergy
)

type product struct {
	id    string
	price int
	// growth 가 1 보다 크면 살 때마다 가격이 그만큼 곱해진다
	growth float64
	// step 은 살 때마다 더해지는 가격이다
	step int
	// onSale 이 false 면 진열만 하고 팔지 않는다
	onSale bool
}

var catalog = []product{
	{id: Proton, price: 10, step: 2, onSale: true},
	{id: Neutron, price: 5, step: 1, onSale: true},
	{id: Electron, price: 30, growth: 1.5, onSale: true},
	{id: Radio, price: 100, onSale: true},
	{id: Microwave, price: 90}, // 랜덤 이벤트가 정해지면 판다
	{id: Infrared, price: 25, onSale: true},
	{id: Visible, price: 8, onSale: true},
	{id: Ultraviolet, price: 30, onSale: true},
	{id: XRay, price: 80, onSale: true},
	{id: Gamma, price: 50, growth: 1.5, onSale: true},
}

func find(id string) (product, bool) {
	for _, p := range catalog {
		if p.id == id {
			return p, true
		}
	}
	return product{}, false
}

// priceAt 은 이미 bought 개를 샀을 때의 가격이다.
func (p product) priceAt(bought int) int {
	if p.growth <= 1 {
		return p.price + p.step*bought
	}
	return int(math.Round(float64(p.price) * math.Pow(p.growth, float64(bought))))
}
