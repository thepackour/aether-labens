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
	p.RecordGoal(time.Now())
	p.Unlock(QuantumLeap)
	unseen(t, p, FirstGoal, QuantumLeap)
	p.SeeAchievements([]string{FirstGoal, "없는 업적"})
	unseen(t, p, QuantumLeap)
	p.RecordGoal(time.Now())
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
	if p.Crystals != 91+5+20 || p.Achievements().Collected != 100 {
		t.Fatalf("crystals %d, collected %d", p.Crystals, p.Achievements().Collected)
	}
}

func TestBackfillGivesWhatOldPlayersAlreadyDid(t *testing.T) {
	p := Restore("a", "a", "a", 0, world.Point{}, 12, 0, nil)
	p.RestoreItems(Items{Electrons: 1, Look: Look{Proton: 2}})
	p.BackfillElement(10)
	p.BackfillAchievements(10)
	p.BackfillEarned(false)
	unseen(t, p, FirstGoal, FusionID(2), FusionID(3), EtherMerch, Stabilization, Excited, CoinPicker)
	// 튜토리얼 4개, 원소 2개, 챌린지 1개
	if p.Crystals != 12+4*5+2*10+20 || p.Achievements().Collected != 12 || p.Achievements().Earned != p.Crystals {
		t.Fatalf("crystals %d, achievements %+v", p.Crystals, p.Achievements())
	}
	if !p.TakeDirty() {
		t.Fatal("다음 저장 때 DB 에 써야 합니다")
	}
	fresh := Restore("b", "b", "b", 0, world.Point{}, 0, 0, nil)
	fresh.BackfillAchievements(0)
	unseen(t, fresh)
}

func TestThreeGoalsWithinAMinuteIsAChainReaction(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	start := time.Now()
	for _, s := range []int{0, 30, 61} { // 첫 번째와 세 번째가 1분 넘게 벌어졌다
		p.RecordGoal(start.Add(time.Duration(s) * time.Second))
	}
	unseen(t, p, FirstGoal)
	p.RecordGoal(start.Add(90 * time.Second)) // 30, 61, 90초
	unseen(t, p, FirstGoal, ChainReaction)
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

func TestUnlockPaysTheRewardOnce(t *testing.T) {
	for id, want := range map[string]Reward{
		CoinPicker:   {Crystals: 5},
		Interference: {Crystals: 5},
		FusionID(2):  {Crystals: 10},
		Schrodinger:  {Crystals: 20},
	} {
		p := New("a", "a", "a", 0, world.Point{})
		p.Unlock(id)
		p.Unlock(id)
		if got := (Reward{p.Crystals}); got != want {
			t.Errorf("%s: got %+v, want %+v", id, got, want)
		}
		// 보상으로 받은 재화는 다른 업적의 조건으로 치지 않는다
		unseen(t, p, id)
	}
}

func TestRewardsForAchievementsUnlockedBeforeRewards(t *testing.T) {
	p := Restore("a", "a", "a", 0, world.Point{}, 3, 0, nil)
	p.RestoreAchievements(Achievements{Unlocked: map[string]time.Time{FirstGoal: {}, QuantumLeap: {}}})
	p.BackfillRewards()
	if p.Crystals != 28 || !p.TakeDirty() {
		t.Fatalf("crystals %d", p.Crystals)
	}
	unseen(t, p) // 이미 알린 업적을 다시 알리지는 않는다

	saved := p.Achievements()
	p.RestoreAchievements(saved)
	p.BackfillRewards()
	if p.Crystals != 28 {
		t.Fatalf("두 번 받았습니다: crystals %d", p.Crystals)
	}
}

func TestEarnedKeepsCountingAndIsRestoredFromWhatIsKnown(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	p.EarnCrystals(30)
	p.CollectCrystals(5)
	p.AddCrystals(-20) // 상점에서 썼다
	if p.Crystals != 15 || p.Achievements().Earned != 35 {
		t.Fatalf("crystals %d, earned %d", p.Crystals, p.Achievements().Earned)
	}
	p.BackfillEarned(true)
	if p.Achievements().Earned != 35 {
		t.Fatal("이미 센 값을 바꾸면 안 됩니다")
	}

	// 세기 전에 40개를 줍고 업적 하나를 달성한 뒤 거의 다 쓴 플레이어
	old := Restore("b", "b", "b", 0, world.Point{}, 3, 0, nil)
	old.RestoreAchievements(Achievements{Collected: 40, Unlocked: map[string]time.Time{QuantumLeap: {}}, Rewarded: true})
	old.BackfillEarned(false)
	if old.Achievements().Earned != 60 || old.Crystals != 3 || !old.TakeDirty() {
		t.Fatalf("earned %d, crystals %d", old.Achievements().Earned, old.Crystals)
	}
}
