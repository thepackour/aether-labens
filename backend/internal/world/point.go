package world

// Point 는 월드 좌표의 한 칸이다.
type Point struct {
	X int `json:"x"`
	Y int `json:"y"`
}

func (p Point) Offset(dx, dy int) Point { return Point{p.X + dx, p.Y + dy} }

func (p Point) ChunkX() int { return floorDiv(p.X, ChunkSize) }

func (p Point) ChunkY() int { return floorDiv(p.Y, ChunkSize) }

func floorDiv(a, b int) int {
	q := a / b
	if (a%b != 0) && ((a < 0) != (b < 0)) {
		q--
	}
	return q
}
