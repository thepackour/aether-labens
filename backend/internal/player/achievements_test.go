package player

import (
	"slices"
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

func unseen(t *testing.T, p *Player, want ...string) {
	t.Helper()
	if got := p.Achievements().Unseen; !slices.Equal(got, want) {
		t.Fatalf("unseen %v, want %v", got, want)
	}
}

func TestSeenAchievementsDoNotComeBack(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	p.AddScore(1)
	p.Unlock(QuantumLeap)
	unseen(t, p, FirstGoal, QuantumLeap)
	p.SeeAchievements([]string{FirstGoal, "없는 업적"})
	unseen(t, p, QuantumLeap)
	p.AddScore(1)
	unseen(t, p, QuantumLeap) // 이미 알린 업적이 다시 나오지 않는다
	if n := len(p.Achievements().Unlocked); n != 2 {
		t.Fatalf("unlocked %d", n)
	}
}

func TestCollectedCrystalsKeepCountingAfterSpending(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	p.CollectCrystals(9)
	p.AddCrystals(-9)
	unseen(t, p)
	p.CollectCrystals(1)
	unseen(t, p, CoinPicker)
	p.CollectCrystals(90)
	unseen(t, p, CoinPicker, ToTheSun)
	if p.Crystals != 91 || p.Achievements().Collected != 100 {
		t.Fatalf("crystals %d, collected %d", p.Crystals, p.Achievements().Collected)
	}
}

func TestBackfillGivesWhatOldPlayersAlreadyDid(t *testing.T) {
	p := Restore("a", "a", "a", 0, world.Point{}, 12, 10, 0, nil)
	p.RestoreItems(Items{Electrons: 1, Look: Look{Proton: 2}})
	p.BackfillElement()
	p.BackfillAchievements()
	unseen(t, p, FirstGoal, FusionID(2), FusionID(3), EtherMerch, Stabilization, Excited, CoinPicker)
	if !p.TakeDirty() {
		t.Fatal("다음 저장 때 DB 에 써야 합니다")
	}
	fresh := Restore("b", "b", "b", 0, world.Point{}, 0, 0, 0, nil)
	fresh.BackfillAchievements()
	unseen(t, fresh)
}

func TestThreeGoalsWithinAMinuteIsAChainReaction(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	start := time.Now()
	for _, s := range []int{0, 30, 61} { // 첫 번째와 세 번째가 1분 넘게 벌어졌다
		p.RecordGoal(start.Add(time.Duration(s) * time.Second))
	}
	unseen(t, p)
	p.RecordGoal(start.Add(90 * time.Second)) // 30, 61, 90초
	unseen(t, p, ChainReaction)
}

func TestSpectrumNeedsEveryEnergyOnce(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	p.RestoreItems(Items{ExtraMoves: 1, Look: Look{Proton: 1}, Energy: map[string]int{"radio": 1}})
	p.BackfillEnergies()
	for _, id := range []string{"radio", "infrared", UltravioletEnergy, XRayEnergy, XRayEnergy} {
		p.AddEnergy(id, 1)
		p.AddEnergy(id, -1)
	}
	unseen(t, p)
	p.AddEnergy("microwave", 1)
	unseen(t, p, Spectrum)
}
