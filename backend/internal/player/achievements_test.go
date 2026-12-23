package player

import (
	"slices"
	"testing"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

func unseen(t *testing.T, p *Player, want ...string) {
	t.Helper()
	if got := p.Achievements().Unseen; !slices.Equal(got, want) {
		t.Fatalf("unseen %v, want %v", got, want)
	}
}

func TestScoreUnlocksEveryElementOnTheWay(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	p.AddScore(1)
	unseen(t, p, FirstGoal)
	p.AddScore(9) // 5점과 10점 경계를 한 번에 넘는다
	unseen(t, p, FirstGoal, FusionID(2), FusionID(3))
	p.SeeAchievements([]string{FirstGoal, FusionID(2), "없는 업적"})
	unseen(t, p, FusionID(3))
	p.AddScore(1)
	unseen(t, p, FusionID(3)) // 이미 알린 업적이 다시 나오지 않는다
	if n := len(p.Achievements().Unlocked); n != 3 {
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
	p.BackfillAchievements()
	unseen(t, p, FirstGoal, FusionID(2), FusionID(3), EtherMerch, Stabilization, Excited, CoinPicker)
	if !p.TakeDirty() {
		t.Fatal("다음 저장 때 DB 에 써야 합니다")
	}
	fresh := Restore("b", "b", "b", 0, world.Point{}, 0, 0, 0, nil)
	fresh.BackfillAchievements()
	unseen(t, fresh)
}
