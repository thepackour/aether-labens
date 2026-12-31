package player

import (
	"maps"
	"slices"
	"strconv"
	"strings"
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
	Interference  = "interference"  // 간섭
)

const (
	Schrodinger   = "schrodinger"    // 슈뢰딩거의 고양이. 달성하기 전에는 화면에 이름과 조건을 숨긴다
	ChainReaction = "chain-reaction" // 연쇄 반응
	Spectrum      = "spectrum"       // 전자기 스펙트럼
)

const (
	// chainGoals 개를 chainWindow 안에 넣으면 연쇄 반응이다.
	chainGoals  = 3
	chainWindow = time.Minute
	// energyKinds 는 상점에서 파는 에너지의 종류 수다.
	energyKinds = 7
)

const (
	coinPickerCrystals = 10
	toTheSunCrystals   = 100
	// ContractionDistance 는 길이 수축을 달성하는 한 번의 이동 거리(칸)다.
	ContractionDistance = 50
)

// Reward 는 업적을 달성하면 한 번 받는 보상이다. 화면에 보이는 값은 프론트의 achievements/achievements.ts 와 맞춘다.
type Reward struct{ Crystals int }

var (
	tutorialReward  = Reward{Crystals: 5}
	elementReward   = Reward{Crystals: 10}
	challengeReward = Reward{Crystals: 20}
)

func rewardOf(id string) Reward {
	switch id {
	case FirstGoal, CoinPicker, EtherMerch, Interference, Stabilization:
		return tutorialReward
	}
	if strings.HasPrefix(id, fusionPrefix) {
		return elementReward
	}
	return challengeReward
}

const fusionPrefix = "fusion-"

// FusionID 는 원자 번호 n(2 이상)인 원소가 되면 달성하는 업적이다.
func FusionID(n int) string { return fusionPrefix + strconv.Itoa(n) }

// Achievements 는 달성한 업적과 누적 기록이다. DB 에는 JSON 한 칸으로 저장한다.
type Achievements struct {
	Unlocked map[string]time.Time `json:"unlocked,omitempty"`
	// Unseen 은 달성했지만 아직 화면에 알리지 못한 업적이다(달성한 순서).
	Unseen []string `json:"unseen,omitempty"`
	// Collected 는 지금까지 맵에서 주운 재화 수다. 상점에서 써도 줄지 않는다.
	Collected int `json:"collected,omitempty"`
	// Earned 는 색 블록과 업적·이벤트 보상까지 더해 지금까지 얻은 재화 수다. 써도 줄지 않는다.
	// 순위는 원소가 높은 순, 같으면 이 값이 큰 순이다.
	Earned int `json:"earned,omitempty"`
	// Energies 는 한 번이라도 얻은 에너지의 이름이다.
	Energies []string `json:"energies,omitempty"`
	// Rewarded 는 달성한 업적의 보상을 모두 받았는지다. 보상이 생기기 전에 저장된 기록만 false 다.
	Rewarded bool `json:"rewarded,omitempty"`
}

// Achievements 는 큐 밖에서 읽을 사본이다.
func (p *Player) Achievements() Achievements {
	a := p.achievements
	a.Unlocked = maps.Clone(a.Unlocked)
	a.Unseen = slices.Clone(a.Unseen)
	a.Energies = slices.Clone(a.Energies)
	return a
}

// RestoreAchievements 는 DB 에서 불러올 때 쓴다. 저장할 변경으로 치지 않는다.
func (p *Player) RestoreAchievements(a Achievements) { p.achievements = a }

// BackfillAchievements 는 업적이 생기기 전부터 있던 플레이어에게 지금 상태로 알 수 있는 업적을 준다.
// 주운 재화는 기록이 없어서 지금 가진 만큼만 센다. 원소와 아이템을 불러온 다음에 부른다.
// score 는 점수가 있던 때 저장된 값이다.
func (p *Player) BackfillAchievements(score int) {
	p.achievements.Rewarded = true // 아래에서 달성시킬 때 보상도 준다
	crystals := p.Crystals         // 보상으로 받는 재화는 주운 것이 아니다
	// 업적이 생기기 전에는 색 블록을 색 칸에 넣어야만 점수가 올랐다
	if score > 0 {
		p.Unlock(FirstGoal)
	}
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
	p.recordCollected(crystals)
	p.dirty = true
}

// BackfillRewards 는 보상이 생기기 전에 달성한 업적의 보상을 한 번 준다.
func (p *Player) BackfillRewards() {
	if p.achievements.Rewarded {
		return
	}
	for id := range p.achievements.Unlocked {
		p.reward(id)
	}
	p.achievements.Rewarded = true
	p.dirty = true
}

// BackfillEarned 는 누적 개수를 세기 전부터 있던 플레이어에게, 저장된 상태로 알 수 있는 만큼 채운다.
// 다른 Backfill 이 준 보상도 들어가도록 불러오기의 맨 끝에 부른다.
func (p *Player) BackfillEarned(counted bool) {
	if counted {
		return
	}
	known := p.achievements.Collected
	for id := range p.achievements.Unlocked {
		known += rewardOf(id).Crystals
	}
	if earned := max(known, p.Crystals); earned != p.achievements.Earned {
		p.achievements.Earned = earned
		p.dirty = true
	}
}

// BackfillEnergies 는 얻은 에너지를 기록하기 전에 산 것 중, 저장된 상태로 알 수 있는 것을 더한다.
func (p *Player) BackfillEnergies() {
	for id, n := range p.items.Energy {
		if n > 0 {
			p.recordEnergy(id)
		}
	}
	if p.items.ExtraMoves > 0 {
		p.recordEnergy(GammaEnergy)
	}
	if p.items.Look != (Look{}) {
		p.recordEnergy(VisibleEnergy)
	}
	if p.items.XRayUsed > 0 {
		p.recordEnergy(XRayEnergy)
	}
}

func (p *Player) recordEnergy(id string) {
	if slices.Contains(p.achievements.Energies, id) {
		return
	}
	p.achievements.Energies = append(p.achievements.Energies, id)
	p.dirty = true
	if len(p.achievements.Energies) >= energyKinds {
		p.Unlock(Spectrum)
	}
}

// RecordGoal 은 색 블록을 색 칸에 넣은 때를 적는다. 1분 안의 일만 보면 되므로 저장하지 않는다.
func (p *Player) RecordGoal(now time.Time) {
	p.Unlock(FirstGoal)
	p.goalTimes = append(p.goalTimes, now)
	if len(p.goalTimes) > chainGoals {
		p.goalTimes = p.goalTimes[len(p.goalTimes)-chainGoals:]
	}
	if len(p.goalTimes) == chainGoals && now.Sub(p.goalTimes[0]) <= chainWindow {
		p.Unlock(ChainReaction)
	}
}

// Unlock 은 업적을 달성시키고 보상을 준다. 이미 달성했으면 아무 일도 하지 않는다.
func (p *Player) Unlock(id string) {
	if _, done := p.achievements.Unlocked[id]; done {
		return
	}
	if p.achievements.Unlocked == nil {
		p.achievements.Unlocked = map[string]time.Time{}
	}
	p.achievements.Unlocked[id] = time.Now().UTC().Truncate(time.Second)
	p.achievements.Unseen = append(p.achievements.Unseen, id)
	p.reward(id)
	p.dirty = true
}

func (p *Player) reward(id string) {
	p.EarnCrystals(rewardOf(id).Crystals)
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
	p.EarnCrystals(n)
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
