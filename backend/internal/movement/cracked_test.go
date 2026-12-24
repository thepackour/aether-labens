package movement

import (
	"testing"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

func TestRefillCrackedRestoresDensityAndKeepsTheRest(t *testing.T) {
	f := newFixture(t)
	kept := pt(10, 10)
	f.w.Set(kept, world.NewCell(world.Cracked, 2))
	f.field.Add(pt(20, 20))

	// 자리가 무작위라 여러 번 비우고 다시 채워 본다
	for range 50 {
		want := f.w.CrackedTarget()
		n, err := f.svc.RefillCracked()
		if err != nil || n != want-1 || f.w.Count(world.Cracked) != want {
			t.Fatalf("placed %d, total %d, want %d (%v)", n, f.w.Count(world.Cracked), want, err)
		}
		if n, _ := f.svc.RefillCracked(); n != 0 {
			t.Fatalf("이미 가득인데 %d 개를 더 놓았습니다", n)
		}
		if f.w.Get(kept) != world.NewCell(world.Cracked, 2) {
			t.Fatal("남아 있던 블록이 바뀌었습니다")
		}
		for _, p := range []world.Point{pt(20, 20), pt(40, 40), pt(41, 40), pt(39, 40), pt(40, 41), pt(40, 39)} {
			if f.w.TypeAt(p) != world.Empty {
				t.Fatalf("재화나 플레이어 자리, 플레이어 바로 옆에 놓았습니다: %v", p)
			}
		}
		for y := range f.w.Height() {
			for x := range f.w.Width() {
				c := f.w.Get(pt(x, y))
				if c.Type() != world.Cracked || pt(x, y) == kept {
					continue
				}
				if c.Value() < 1 || c.Value() > world.MaxCrackedDurability {
					t.Fatalf("내구도 %d", c.Value())
				}
				f.w.Set(pt(x, y), world.EmptyCell)
			}
		}
	}
}

func TestRefillCrackedStopsWhenMapIsFull(t *testing.T) {
	f := newFixture(t)
	for y := range f.w.Height() {
		for x := range f.w.Width() {
			f.w.Set(pt(x, y), world.NewCell(world.Wall, 0))
		}
	}
	f.w.Set(pt(5, 5), world.EmptyCell)
	if n, err := f.svc.RefillCracked(); n != 1 || err != nil {
		t.Fatalf("placed %d (%v)", n, err)
	}
}
