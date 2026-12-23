package player

const (
	// LookColors 는 고를 수 있는 색, LookEffects 는 주변 이펙트, LookTrails 는 이동 빛 모양의 수다. 프론트의 game/look.ts 와 맞춘다.
	LookColors  = 12
	LookEffects = 4
	LookTrails  = 1
)

// Look 은 꾸미기로 바꾼 캐릭터 모습이다. 0 은 기본, 1 부터가 고른 번호다.
type Look struct {
	Proton   int `json:"proton"`
	Neutron  int `json:"neutron"`
	Electron int `json:"electron"`
	Orbit    int `json:"orbit"`
	Effect   int `json:"effect"`
	Trail    int `json:"trail"`
}

func (l Look) Valid() bool {
	for _, c := range []int{l.Proton, l.Neutron, l.Electron, l.Orbit} {
		if c < 0 || c > LookColors {
			return false
		}
	}
	return l.Effect >= 0 && l.Effect <= LookEffects && l.Trail >= 0 && l.Trail <= LookTrails
}

// Cost 는 이 모습에서 next 로 바꾸는 데 드는 가시광선 에너지다. 바꾸는 곳마다 1개이고, 기본으로 되돌리는 것은 공짜다.
func (l Look) Cost(next Look) int {
	n := 0
	for _, c := range [][2]int{{l.Proton, next.Proton}, {l.Neutron, next.Neutron}, {l.Electron, next.Electron},
		{l.Orbit, next.Orbit}, {l.Effect, next.Effect}, {l.Trail, next.Trail}} {
		if c[1] != 0 && c[0] != c[1] {
			n++
		}
	}
	return n
}
