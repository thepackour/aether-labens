package world

// ColorCount 는 색상 블록과 색 칸의 색 가짓수다.
const ColorCount = 6

const (
	// MaxCrackedDurability 는 새로 놓는 금 간 블록의 최대 내구도다. 1부터 이 값까지 고르게 뽑는다.
	MaxCrackedDurability = 5
	// cellsPerCracked 칸마다 금 간 블록을 하나씩 둔다.
	cellsPerCracked = 70
)

// Generate 는 시드로 고정 맵을 만든다. 같은 시드면 항상 같은 맵이고,
// Spring Boot 버전(java.util.Random)과도 같은 맵이 나온다.
func Generate(seed int64, widthChunks, heightChunks int) *World {
	w := New(widthChunks, heightChunks)
	r := newJavaRandom(seed)
	width, height := w.Width(), w.Height()
	wall := func() Cell { return NewCell(Wall, r.nextInt(4)) }

	// 바깥 테두리 벽
	for x := 0; x < width; x++ {
		w.Set(Point{x, 0}, wall())
		w.Set(Point{x, height - 1}, wall())
	}
	for y := 0; y < height; y++ {
		w.Set(Point{0, y}, wall())
		w.Set(Point{width - 1, y}, wall())
	}

	area := width * height

	// 1~4칸짜리 벽 조각
	for i := 0; i < area/28; i++ {
		x := 1 + r.nextInt(width-2)
		y := 1 + r.nextInt(height-2)
		length := 1 + r.nextInt(4)
		horizontal := r.nextBoolean()
		for k := 0; k < length; k++ {
			px, py := x, y+k
			if horizontal {
				px, py = x+k, y
			}
			if px > 0 && py > 0 && px < width-1 && py < height-1 {
				w.Set(Point{px, py}, wall())
			}
		}
	}

	// L자 벽
	for i := 0; i < area/220; i++ {
		x := 2 + r.nextInt(width-5)
		y := 2 + r.nextInt(height-5)
		dx, dy := -1, -1
		if r.nextBoolean() {
			dx = 1
		}
		if r.nextBoolean() {
			dy = 1
		}
		w.Set(Point{x, y}, wall())
		w.Set(Point{x + dx, y}, wall())
		w.Set(Point{x, y + dy}, wall())
	}

	// 큰 덩어리 (2x2 ~ 3x3)
	for i := 0; i < area/600; i++ {
		size := 2 + r.nextInt(2)
		x := 2 + r.nextInt(width-size-3)
		y := 2 + r.nextInt(height-size-3)
		for dy := 0; dy < size; dy++ {
			for dx := 0; dx < size; dx++ {
				w.Set(Point{x + dx, y + dy}, wall())
			}
		}
	}

	randomEmpty := func() Point {
		for {
			p := Point{1 + r.nextInt(width-2), 1 + r.nextInt(height-2)}
			if w.TypeAt(p) == Empty {
				return p
			}
		}
	}

	// 금 간 블록
	for i := 0; i < area/cellsPerCracked; i++ {
		p := randomEmpty()
		w.Set(p, NewCell(Cracked, 1+r.nextInt(MaxCrackedDurability)))
	}

	// 색상 블록
	for i := 0; i < area/90; i++ {
		p := randomEmpty()
		w.Set(p, NewCell(Color, r.nextInt(ColorCount)))
	}
	return w
}
