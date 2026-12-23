package world

import "fmt"

// CellType 은 칸 1바이트의 상위 4비트다. 충돌 동작이 다른 종류만 나눈다.
type CellType uint8

const (
	Empty   CellType = 0
	Wall    CellType = 1
	Cracked CellType = 2
	Color   CellType = 3
	Goal    CellType = 4
)

// Solid 는 부딪히면 멈추는 칸인지다. 아직 배정하지 않은 종류는 빈칸으로 본다.
func (t CellType) Solid() bool { return t == Wall || t == Cracked || t == Color }

// Cell 은 칸 1바이트다: 상위 4비트 = 종류, 하위 4비트 = 내부 값.
//   - 벽: 겉모양 번호
//   - 금 간 블록: 남은 내구도(1~15)
//   - 색상 블록: 색 번호
//   - 색 칸: 색 번호. 플레이어는 그냥 지나가고, 같은 색 블록이 들어가면 점수가 된다
type Cell uint8

const EmptyCell Cell = 0

func NewCell(t CellType, value int) Cell {
	if value < 0 || value > 15 {
		panic(fmt.Sprintf("내부 값은 0~15 이어야 합니다: %d", value))
	}
	return Cell(uint8(t)<<4 | uint8(value))
}

func (c Cell) Type() CellType {
	switch t := CellType(c >> 4); t {
	case Wall, Cracked, Color, Goal:
		return t
	default:
		return Empty
	}
}

func (c Cell) Value() int { return int(c & 0x0F) }
