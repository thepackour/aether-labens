package world

import "fmt"

const (
	ChunkSize = 32
	CellCount = ChunkSize * ChunkSize
)

// Chunk 는 32x32 칸 묶음이다. 칸 하나는 1바이트, 인덱스는 y*32 + x.
type Chunk struct {
	CX, CY int
	cells  [CellCount]byte
	// DB 에 아직 쓰지 않은 변경이 있는지
	dirty bool
}

func NewChunk(cx, cy int) *Chunk {
	return &Chunk{CX: cx, CY: cy, dirty: true}
}

// LoadChunk 는 저장된 1024바이트로 청크를 만든다. 저장할 변경으로 치지 않는다.
func LoadChunk(cx, cy int, cells []byte) (*Chunk, error) {
	if len(cells) != CellCount {
		return nil, fmt.Errorf("청크 (%d,%d) 는 %d바이트여야 합니다: %d", cx, cy, CellCount, len(cells))
	}
	c := &Chunk{CX: cx, CY: cy}
	copy(c.cells[:], cells)
	return c, nil
}

func (c *Chunk) Get(lx, ly int) Cell { return Cell(c.cells[ly*ChunkSize+lx]) }

func (c *Chunk) Set(lx, ly int, cell Cell) {
	i := ly*ChunkSize + lx
	if c.cells[i] != byte(cell) {
		c.cells[i] = byte(cell)
		c.dirty = true
	}
}

func (c *Chunk) Bytes() []byte {
	out := make([]byte, CellCount)
	copy(out, c.cells[:])
	return out
}

// TakeDirty 는 저장할 변경이 있었는지 돌려주고 표시를 지운다.
func (c *Chunk) TakeDirty() bool {
	was := c.dirty
	c.dirty = false
	return was
}

func (c *Chunk) MarkDirty() { c.dirty = true }
