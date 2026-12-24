package movement

import (
	"testing"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

func TestRefillCrackedRestoresDensityAndKeepsTheRest(t *testing.T) {
	f := newFixture(t)
	kept := pt(10, 10)
	f.w.Set(kept, world.NewCell(world.Cracked, 2))
	f.field.Add(pt(20, 20))

	away := player.New("p2", player.HashToken("u"), "away", 1, pt(60, 60))
	f.repo.Save(away)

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
		for _, p := range []world.Point{pt(20, 20), pt(40, 40), pt(41, 40), pt(39, 40), pt(40, 41), pt(40, 39),
			pt(60, 60), pt(61, 60), pt(59, 60), pt(60, 61), pt(60, 59)} {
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

// 빈칸을 (5,5)와 (7,7)만 남긴다.
func fillExceptTwo(f *fixture) {
	for y := range f.w.Height() {
		for x := range f.w.Width() {
			f.w.Set(pt(x, y), world.NewCell(world.Wall, 0))
		}
	}
	f.w.Set(pt(5, 5), world.EmptyCell)
	f.w.Set(pt(7, 7), world.EmptyCell)
}

func TestNewBlocksAvoidWhereAwayPlayersReturn(t *testing.T) {
	f := newFixture(t)
	fillExceptTwo(f)
	none := func(world.Point) bool { return false }
	away := player.New("p2", player.HashToken("u"), "away", 1, pt(5, 5))
	f.repo.Save(away)
	for range 20 {
		if got, ok := f.svc.randomFree(none); !ok || got != pt(7, 7) {
			t.Fatalf("got %v %v", got, ok)
		}
	}
	// 남은 빈칸이 그 자리뿐이면 색 블록이 사라지지 않게 그 자리라도 쓴다
	f.w.Set(pt(7, 7), world.NewCell(world.Wall, 0))
	if got, ok := f.svc.randomFree(none); !ok || got != pt(5, 5) {
		t.Fatalf("got %v %v", got, ok)
	}
}
