package player

import (
	"testing"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

func TestLegacyElement(t *testing.T) {
	for score, want := range map[int]int{0: 1, 4: 1, 5: 2, 9: 2, 10: 3, 20: 4, 1_310_719: 19, 1_310_720: 20, 9_999_999: 20} {
		if got := legacyElement(score); got != want {
			t.Errorf("score %d: %d, want %d", score, got, want)
		}
	}
}

// 프론트의 game/atom.test.ts 와 같은 값이어야 한다.
func TestScoreFor(t *testing.T) {
	want := []int{0, 5, 7, 8, 11, 14, 19, 24, 31, 41, 53, 69, 90, 116, 151, 197, 256, 333, 433, 562}
	for i, w := range want {
		if got := ScoreFor(i + 1); got != w {
			t.Errorf("원자 번호 %d: %d, want %d", i+1, got, w)
		}
	}
}

func TestRecipes(t *testing.T) {
	for z, want := range map[int]Recipe{1: {5, 1, 2}, 2: {7, 1, 2}, 5: {14, 1, 0}, 18: {433, 1, 0}, 19: {562, 1, 0}} {
		p := New("a", "a", "a", 0, world.Point{})
		p.RestoreElement(z)
		if got, ok := p.NextFusion(); !ok || got != want {
			t.Errorf("원자 번호 %d: %+v, want %+v", z, got, want)
		}
	}
	last := New("a", "a", "a", 0, world.Point{})
	last.RestoreElement(maxAtomicNumber)
	if _, ok := last.NextFusion(); ok || last.Fuse() {
		t.Fatal("칼슘 다음은 없다")
	}
}

func TestFuseNeedsScoreAndParticles(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	p.AddProton()
	p.AddNeutron()
	p.AddNeutron()
	p.AddScore(4)
	if p.Fuse() {
		t.Fatal("점수가 모자란다")
	}
	p.AddScore(20)
	if p.Element() != 1 {
		t.Fatal("점수만으로는 업그레이드되지 않는다")
	}
	if !p.Fuse() || p.Element() != 2 || p.Protons() != 0 || p.Neutrons() != 0 || p.Score() != 24 {
		t.Fatalf("element %d, items %+v, score %d", p.Element(), p.Items(), p.Score())
	}
	if p.Fuse() {
		t.Fatal("입자가 없다")
	}
	unseen(t, p, FirstGoal, FusionID(2))
}
