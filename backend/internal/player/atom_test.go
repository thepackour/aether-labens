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

func TestFusionCostGrowsWithEveryParticle(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	check := func(paid, total int) {
		t.Helper()
		if gotPaid, gotTotal := p.FusionCost(); gotPaid != paid || gotTotal != total {
			t.Fatalf("원자 번호 %d: %d / %d, want %d / %d", p.Element(), gotPaid, gotTotal, paid, total)
		}
	}
	check(0, 10+5+7) // 양성자 10, 중성자 5 와 6.5
	p.AddNeutron()
	check(5, 22)
	p.AddProton()
	p.AddNeutron()
	check(22, 22)
	p.Fuse()
	check(0, 13+8+11)
	p.RestoreElement(maxAtomicNumber)
	check(0, 0)
}

func TestRecipes(t *testing.T) {
	for z, want := range map[int]Recipe{1: {1, 2}, 2: {1, 2}, 5: {1, 0}, 18: {1, 0}, 19: {1, 0}} {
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

func TestFuseNeedsParticles(t *testing.T) {
	p := New("a", "a", "a", 0, world.Point{})
	p.AddProton()
	p.AddNeutron()
	if p.Fuse() {
		t.Fatal("중성자가 하나 모자란다")
	}
	p.AddNeutron()
	if !p.Fuse() || p.Element() != 2 || p.Protons() != 0 || p.Neutrons() != 0 {
		t.Fatalf("element %d, items %+v", p.Element(), p.Items())
	}
	if p.Fuse() {
		t.Fatal("입자가 없다")
	}
	unseen(t, p, FusionID(2))
}
