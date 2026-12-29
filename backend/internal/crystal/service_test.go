package crystal

import (
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

func newService(t *testing.T, w *world.World, people ...world.Point) *Service {
	t.Helper()
	q := world.NewQueue()
	t.Cleanup(q.Close)
	return &Service{Field: NewField(), World: w, Queue: q, Broadcaster: realtime.NewBroadcaster(), Location: time.UTC,
		PerCell: 150.0 / (94 * 94), Occupied: func(world.Point) bool { return false },
		People: func() []world.Point { return people }}
}

func TestGrowAddsOnePerEmptyChunkUntilFull(t *testing.T) {
	s := newService(t, world.Generate(20261216, 3, 3), world.Point{X: 40, Y: 40})
	near := s.Broadcaster.Subscribe(func() world.Point { return world.Point{X: 40, Y: 40} }, nil)
	<-near.C() // hello

	if n, err := s.Grow(); err != nil || n != 8 {
		t.Fatalf("grew %d, %v, want 8", n, err)
	}
	if m := <-near.C(); m.Type != realtime.CrystalsAdded {
		t.Fatalf("event %q", m.Type)
	}
	for range chunkMax + 3 {
		if _, err := s.Grow(); err != nil {
			t.Fatal(err)
		}
	}
	for cy := range 3 {
		for cx := range 3 {
			want := chunkMax
			if cx == 1 && cy == 1 {
				want = 0 // 사람이 있는 청크
			}
			if n := len(s.Field.InChunk(cx, cy)); n != want {
				t.Errorf("chunk %d,%d has %d, want %d", cx, cy, n, want)
			}
		}
	}
	if n, _ := s.Grow(); n != 0 {
		t.Fatalf("grew %d in full chunks", n)
	}
}

func TestRespawnScattersDailyAmount(t *testing.T) {
	s := newService(t, world.Generate(20261216, 3, 3))
	if err := s.Respawn(false); err != nil || s.Field.Len() != 150 {
		t.Fatalf("%d crystals, %v", s.Field.Len(), err)
	}
}

func TestEasyCellsSkipsCellsNobodySlidesThrough(t *testing.T) {
	// 가운데(4,4)는 가로·세로 어느 길로도 들어설 곳이 없고, 가장자리는 늘 지나간다
	w := world.New(1, 1)
	wall := world.NewCell(world.Wall, 0)
	for y := range world.ChunkSize {
		for x := range world.ChunkSize {
			if x == 0 || y == 0 || x > 8 || y > 8 {
				w.Set(world.Point{X: x, Y: y}, wall)
			}
		}
	}
	// 벽에 둘러싸인 방. 여기서 시작한 사람만 닿는다
	w.Set(world.Point{X: 20, Y: 20}, world.EmptyCell)
	w.Set(world.Point{X: 21, Y: 20}, world.EmptyCell)

	easy := map[world.Point]bool{}
	for _, p := range easyCells(w) {
		easy[p] = true
	}
	for _, p := range []world.Point{{X: 1, Y: 4}, {X: 4, Y: 1}, {X: 8, Y: 8}} {
		if !easy[p] {
			t.Errorf("%v should be easy", p)
		}
	}
	for _, p := range []world.Point{{X: 4, Y: 4}, {X: 20, Y: 20}, {X: 21, Y: 20}} {
		if easy[p] {
			t.Errorf("%v should not be easy", p)
		}
	}
}
