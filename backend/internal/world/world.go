package world

import "fmt"

// World 는 청크로 나뉜 하나의 공유 맵이다. 읽기·쓰기 모두 명령 큐(Queue) 안에서만 한다.
type World struct {
	widthChunks, heightChunks int
	chunks                    []*Chunk
}

func New(widthChunks, heightChunks int) *World {
	w := &World{widthChunks: widthChunks, heightChunks: heightChunks}
	w.chunks = make([]*Chunk, widthChunks*heightChunks)
	for cy := 0; cy < heightChunks; cy++ {
		for cx := 0; cx < widthChunks; cx++ {
			w.chunks[cy*widthChunks+cx] = NewChunk(cx, cy)
		}
	}
	return w
}

func (w *World) WidthChunks() int  { return w.widthChunks }
func (w *World) HeightChunks() int { return w.heightChunks }
func (w *World) Width() int        { return w.widthChunks * ChunkSize }
func (w *World) Height() int       { return w.heightChunks * ChunkSize }

func (w *World) InBounds(p Point) bool {
	return p.X >= 0 && p.Y >= 0 && p.X < w.Width() && p.Y < w.Height()
}

func (w *World) HasChunk(cx, cy int) bool {
	return cx >= 0 && cy >= 0 && cx < w.widthChunks && cy < w.heightChunks
}

func (w *World) Chunk(cx, cy int) *Chunk { return w.chunks[cy*w.widthChunks+cx] }

func (w *World) Chunks() []*Chunk { return w.chunks }

// PutChunk 는 DB 에서 불러온 청크로 바꿔 끼운다.
func (w *World) PutChunk(c *Chunk) error {
	if !w.HasChunk(c.CX, c.CY) {
		return fmt.Errorf("맵 밖의 청크입니다: %d,%d", c.CX, c.CY)
	}
	w.chunks[c.CY*w.widthChunks+c.CX] = c
	return nil
}

// Get 은 맵 밖이면 벽을 돌려준다.
func (w *World) Get(p Point) Cell {
	if !w.InBounds(p) {
		return NewCell(Wall, 0)
	}
	return w.Chunk(p.X/ChunkSize, p.Y/ChunkSize).Get(p.X%ChunkSize, p.Y%ChunkSize)
}

func (w *World) Set(p Point, c Cell) {
	w.Chunk(p.X/ChunkSize, p.Y/ChunkSize).Set(p.X%ChunkSize, p.Y%ChunkSize, c)
}

func (w *World) TypeAt(p Point) CellType { return w.Get(p).Type() }

// Count 는 맵 전체에 있는 그 종류의 칸 수다.
func (w *World) Count(t CellType) int {
	n := 0
	for _, c := range w.chunks {
		for _, b := range c.cells {
			if Cell(b).Type() == t {
				n++
			}
		}
	}
	return n
}

// CrackedTarget 은 지금 맵 크기에서 매일 채워 두는 금 간 블록 수다. 처음 맵을 만들 때와 같은 밀도다.
func (w *World) CrackedTarget() int { return w.Width() * w.Height() / cellsPerCracked }
