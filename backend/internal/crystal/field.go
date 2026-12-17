// Package crystal 은 맵에 흩어진 재화(에테르 결정)를 맡는다. 칸 데이터와 따로 둔다.
package crystal

import (
	"sync"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

// Field 는 명령 큐 안에서 바꾸고, 청크 조회처럼 큐 밖에서 읽을 수도 있어 잠금을 둔다.
type Field struct {
	mu     sync.RWMutex
	points map[world.Point]struct{}
	dirty  bool
}

func NewField() *Field { return &Field{points: map[world.Point]struct{}{}} }

func (f *Field) Has(p world.Point) bool {
	f.mu.RLock()
	defer f.mu.RUnlock()
	_, ok := f.points[p]
	return ok
}

func (f *Field) Add(p world.Point) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.points[p]; !ok {
		f.points[p] = struct{}{}
		f.dirty = true
	}
}

// Take 는 실제로 있던 결정을 주웠는지 돌려준다.
func (f *Field) Take(p world.Point) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.points[p]; !ok {
		return false
	}
	delete(f.points, p)
	f.dirty = true
	return true
}

func (f *Field) Clear() {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.points) > 0 {
		f.points = map[world.Point]struct{}{}
		f.dirty = true
	}
}

// Load 는 DB 에서 불러올 때 쓴다. 저장할 변경으로 치지 않는다.
func (f *Field) Load(points []world.Point) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.points = make(map[world.Point]struct{}, len(points))
	for _, p := range points {
		f.points[p] = struct{}{}
	}
	f.dirty = false
}

func (f *Field) Len() int {
	f.mu.RLock()
	defer f.mu.RUnlock()
	return len(f.points)
}

func (f *Field) Snapshot() []world.Point {
	f.mu.RLock()
	defer f.mu.RUnlock()
	out := make([]world.Point, 0, len(f.points))
	for p := range f.points {
		out = append(out, p)
	}
	return out
}

func (f *Field) InChunk(cx, cy int) []world.Point {
	f.mu.RLock()
	defer f.mu.RUnlock()
	out := []world.Point{}
	for p := range f.points {
		if p.ChunkX() == cx && p.ChunkY() == cy {
			out = append(out, p)
		}
	}
	return out
}

func (f *Field) TakeDirty() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	was := f.dirty
	f.dirty = false
	return was
}

func (f *Field) MarkDirty() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.dirty = true
}
