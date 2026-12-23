package player

import (
	"maps"
	"slices"
	"strconv"
	"time"
)

// 업적 이름은 프론트의 achievements/achievements.ts 와 맞춘다. 원소 업적은 FusionID 로 만든다.
const (
	FirstGoal     = "first-goal"    // 시작
	CoinPicker    = "coin-picker"   // 동전 줍기
	EtherMerch    = "ether-merch"   // Ether=merch²
	Stabilization = "stabilization" // 안정화
	Contraction   = "contraction"   // 길이 수축
	QuantumLeap   = "quantum-leap"  // 양자 도약
	Excited       = "excited"       // 들뜬 상태
	Expanding     = "expanding"     // 우주 팽창
	ToTheSun      = "to-the-sun"    // 수소 모아 태양까지
	Interference  = "interference"  // 간섭. 이벤트가 생기면 참여할 때 Unlock 한다
)

const (
	coinPickerCrystals = 10
	toTheSunCrystals   = 100
	// ContractionDistance 는 길이 수축을 달성하는 한 번의 이동 거리(칸)다.
	ContractionDistance = 50
)

// FusionID 는 원자 번호 n(2 이상)인 원소가 되면 달성하는 업적이다.
func FusionID(n int) string { return "fusion-" + strconv.Itoa(n) }

// Achievements 는 달성한 업적과 누적 기록이다. DB 에는 JSON 한 칸으로 저장한다.
type Achievements struct {
	Unlocked map[string]time.Time `json:"unlocked,omitempty"`
	// Unseen 은 달성했지만 아직 화면에 알리지 못한 업적이다(달성한 순서).
	Unseen []string `json:"unseen,omitempty"`
	// Collected 는 지금까지 맵에서 주운 재화 수다. 상점에서 써도 줄지 않는다.
	Collected int `json:"collected,omitempty"`
}

// Achievements 는 큐 밖에서 읽을 사본이다.
func (p *Player) Achievements() Achievements {
	a := p.achievements
	a.Unlocked = maps.Clone(a.Unlocked)
	a.Unseen = slices.Clone(a.Unseen)
	return a
}

// RestoreAchievements 는 DB 에서 불러올 때 쓴다. 저장할 변경으로 치지 않는다.
func (p *Player) RestoreAchievements(a Achievements) { p.achievements = a }

// BackfillAchievements 는 업적이 생기기 전부터 있던 플레이어에게 지금 상태로 알 수 있는 업적을 준다.
// 주운 재화는 기록이 없어서 지금 가진 만큼만 센다. 원소와 아이템을 불러온 다음에 부른다.
func (p *Player) BackfillAchievements() {
	p.unlockFirstGoal()
	for n := 2; n <= p.Element(); n++ {
		p.Unlock(FusionID(n))
	}
	if p.items.Electrons > 0 || p.items.ExtraMoves > 0 || len(p.items.Energy) > 0 ||
		p.items.Look != (Look{}) || p.items.XRayUsed > 0 {
		p.Unlock(EtherMerch)
	}
	if p.items.Electrons > 0 {
		p.Unlock(Stabilization)
	}
	if p.items.XRayUsed > 0 {
		p.Unlock(QuantumLeap)
	}
	if p.items.Look != (Look{}) {
		p.Unlock(Excited)
	}
	p.recordCollected(p.Crystals)
	p.dirty = true
}

// Unlock 은 업적을 달성시킨다. 이미 달성했으면 아무 일도 하지 않는다.
func (p *Player) Unlock(id string) {
	if _, done := p.achievements.Unlocked[id]; done {
		return
	}
	if p.achievements.Unlocked == nil {
		p.achievements.Unlocked = map[string]time.Time{}
	}
	p.achievements.Unlocked[id] = time.Now().UTC().Truncate(time.Second)
	p.achievements.Unseen = append(p.achievements.Unseen, id)
	p.dirty = true
}

// SeeAchievements 는 화면에 알린 업적을 알릴 목록에서 뺀다.
func (p *Player) SeeAchievements(ids []string) {
	before := len(p.achievements.Unseen)
	p.achievements.Unseen = slices.DeleteFunc(p.achievements.Unseen, func(id string) bool { return slices.Contains(ids, id) })
	if len(p.achievements.Unseen) != before {
		p.dirty = true
	}
}

// CollectCrystals 는 맵에서 재화를 n 개 주웠을 때 부른다.
func (p *Player) CollectCrystals(n int) {
	if n <= 0 {
		return
	}
	p.AddCrystals(n)
	p.recordCollected(n)
}

func (p *Player) recordCollected(n int) {
	p.achievements.Collected += n
	if p.achievements.Collected >= coinPickerCrystals {
		p.Unlock(CoinPicker)
	}
	if p.achievements.Collected >= toTheSunCrystals {
		p.Unlock(ToTheSun)
	}
}

// unlockFirstGoal: 점수는 색 블록을 색 칸에 넣어야만 오르므로, 점수가 있으면 첫 업적도 달성한 것이다.
func (p *Player) unlockFirstGoal() {
	if p.score > 0 {
		p.Unlock(FirstGoal)
	}
}
