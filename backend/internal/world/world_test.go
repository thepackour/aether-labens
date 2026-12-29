package world

import (
	"crypto/sha256"
	"encoding/hex"
	"testing"
)

func TestCellEncoding(t *testing.T) {
	c := NewCell(Cracked, 5)
	if byte(c) != 0x25 || c.Type() != Cracked || c.Value() != 5 {
		t.Fatalf("got %#x %v %d", byte(c), c.Type(), c.Value())
	}
	// 아직 배정 안 된 종류는 빈칸으로 본다
	if Cell(0xF3).Type() != Empty || Cell(0xF3).Value() != 3 {
		t.Fatal("unknown type should read as empty")
	}
}

func TestNewCellPanicsOnLargeValue(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("expected panic")
		}
	}()
	NewCell(Wall, 16)
}

func worldHash(w *World) string {
	h := sha256.New()
	for _, c := range w.Chunks() {
		h.Write(c.Bytes())
	}
	return hex.EncodeToString(h.Sum(nil))
}

// Spring Boot 버전(java.util.Random)으로 만든 맵의 해시와 같아야 한다.
func TestGenerateMatchesJavaVersion(t *testing.T) {
	cases := []struct {
		seed int64
		w, h int
		want string
	}{
		{20261216, 3, 3, "eccb635a1f3fdf9dc97196a50529a33ddb77b7fd8d921d42506983fa3fb275bd"},
		{42, 2, 2, "01687caf979d5fcbd2e5fab44ad05ca775ee1d702b4eec5295052c4cceb60051"},
	}
	for _, c := range cases {
		if got := worldHash(Generate(c.seed, c.w, c.h)); got != c.want {
			t.Errorf("seed %d: got %s want %s", c.seed, got, c.want)
		}
	}
}

func TestBordersAreWalls(t *testing.T) {
	w := Generate(7, 3, 3)
	for x := 0; x < w.Width(); x++ {
		if w.TypeAt(Point{x, 0}) != Wall || w.TypeAt(Point{x, w.Height() - 1}) != Wall {
			t.Fatalf("border not wall at x=%d", x)
		}
	}
	for y := 0; y < w.Height(); y++ {
		if w.TypeAt(Point{0, y}) != Wall || w.TypeAt(Point{w.Width() - 1, y}) != Wall {
			t.Fatalf("border not wall at y=%d", y)
		}
	}
}

func TestExpandKeepsOldCellsAndOpensSeam(t *testing.T) {
	w := Generate(7, 3, 3)
	for _, size := range [][2]int{{4, 3}, {4, 4}, {5, 4}} {
		oldW, oldH := w.Width(), w.Height()
		before := map[Point]Cell{}
		for y := range oldH {
			for x := range oldW {
				before[Point{x, y}] = w.Get(Point{x, y})
			}
		}
		w.Expand(7)
		if w.WidthChunks() != size[0] || w.HeightChunks() != size[1] {
			t.Fatalf("size %dx%d, want %v", w.WidthChunks(), w.HeightChunks(), size)
		}
		open := 0
		for p, c := range before {
			seam := w.Width() > oldW && p.X == oldW-1 || w.Height() > oldH && p.Y == oldH-1
			if !seam && w.Get(p) != c {
				t.Fatalf("옛 칸 %v 이 바뀌었습니다", p)
			}
			if seam && !w.TypeAt(p).Solid() {
				open++
			}
		}
		if open < 40 {
			t.Fatalf("옛 바깥벽이 %d칸만 열렸습니다", open)
		}
		for y := range w.Height() {
			for x := range w.Width() {
				edge := x == 0 || y == 0 || x == w.Width()-1 || y == w.Height()-1
				if edge && w.TypeAt(Point{x, y}) != Wall {
					t.Fatalf("바깥벽이 뚫렸습니다: %d,%d", x, y)
				}
			}
		}
	}
}

func TestPointChunkFloors(t *testing.T) {
	if (Point{-1, 33}).ChunkX() != -1 || (Point{-1, 33}).ChunkY() != 1 {
		t.Fatal("floorDiv")
	}
}

func TestBlockOverGoalKeepsBothColors(t *testing.T) {
	for goal := range ColorCount {
		for color := range ColorCount {
			under := NewCell(Goal, goal)
			c := under.WithBlock(color)
			if c.Type() != Color || c.Value() != color || c.WithoutBlock() != under {
				t.Fatalf("goal %d color %d: %#x", goal, color, byte(c))
			}
		}
	}
	if c := EmptyCell.WithBlock(4); c != NewCell(Color, 4) || c.WithoutBlock() != EmptyCell {
		t.Fatalf("%#x", byte(c))
	}
}
