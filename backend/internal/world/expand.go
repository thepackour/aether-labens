package world

import "math/rand/v2"

// Region 은 확장으로 새로 생긴 칸 범위다. X1, Y1 은 포함하지 않는다.
type Region struct{ X0, Y0, X1, Y1 int }

func (r Region) Area() int { return (r.X1 - r.X0) * (r.Y1 - r.Y0) }

func (r Region) RandomPoint() Point {
	return Point{r.X0 + rand.IntN(r.X1-r.X0), r.Y0 + rand.IntN(r.Y1-r.Y0)}
}

// NextSize 는 다음 확장 뒤의 크기다. 오른쪽과 아래쪽에 번갈아 한 줄씩 붙어 정사각형에 가깝게 자란다.
func (w *World) NextSize() (widthChunks, heightChunks int) {
	if w.widthChunks <= w.heightChunks {
		return w.widthChunks + 1, w.heightChunks
	}
	return w.widthChunks, w.heightChunks + 1
}

// Expand 는 맵 오른쪽이나 아래쪽에 청크 한 줄을 붙인다. 좌표가 그대로라 플레이어와 블록은 움직이지 않는다.
// 맞닿은 옛 바깥벽만 헐어 새 구역과 섞고, 그 안쪽 칸은 건드리지 않는다.
func (w *World) Expand(seed int64) Region {
	oldWidth, oldHeight := w.Width(), w.Height()
	width, height := w.NextSize()
	horizontal := width > w.widthChunks
	w.resize(width, height)

	r := rand.New(rand.NewPCG(uint64(seed), uint64(width*height)))
	wall := func() Cell { return NewCell(Wall, r.IntN(4)) }

	// 옛 바깥벽 줄부터 새 바깥벽 안쪽까지를 새로 만든다
	region := Region{1, 1, w.Width() - 1, w.Height() - 1}
	if horizontal {
		region.X0 = oldWidth - 1
	} else {
		region.Y0 = oldHeight - 1
	}
	for y := region.Y0; y < region.Y1; y++ {
		for x := region.X0; x < region.X1; x++ {
			w.Set(Point{x, y}, EmptyCell)
		}
	}
	if horizontal {
		for x := oldWidth; x < w.Width(); x++ {
			w.Set(Point{x, 0}, wall())
			w.Set(Point{x, w.Height() - 1}, wall())
		}
		for y := 0; y < w.Height(); y++ {
			w.Set(Point{w.Width() - 1, y}, wall())
		}
	} else {
		for y := oldHeight; y < w.Height(); y++ {
			w.Set(Point{0, y}, wall())
			w.Set(Point{w.Width() - 1, y}, wall())
		}
		for x := 0; x < w.Width(); x++ {
			w.Set(Point{x, w.Height() - 1}, wall())
		}
	}

	w.fill(region, r, wall)
	return region
}

// fill 은 빈 구역에 처음 맵(Generate)과 같은 밀도로 벽과 블록, 색 칸을 놓는다.
func (w *World) fill(region Region, r *rand.Rand, wall func() Cell) {
	area := region.Area()
	random := func() Point {
		return Point{region.X0 + r.IntN(region.X1-region.X0), region.Y0 + r.IntN(region.Y1-region.Y0)}
	}
	set := func(p Point) {
		if p.X >= region.X0 && p.Y >= region.Y0 && p.X < region.X1 && p.Y < region.Y1 {
			w.Set(p, wall())
		}
	}
	either := func() int { return 1 - 2*r.IntN(2) }

	for range area / 28 { // 1~4칸짜리 벽 조각
		p, dx := random(), r.IntN(2)
		for k := range 1 + r.IntN(4) {
			set(p.Offset(k*dx, k*(1-dx)))
		}
	}
	for range area / 220 { // L자 벽
		p := random()
		set(p)
		set(p.Offset(either(), 0))
		set(p.Offset(0, either()))
	}
	for range area / 600 { // 큰 덩어리
		p, size := random(), 2+r.IntN(2)
		for dy := range size {
			for dx := range size {
				set(p.Offset(dx, dy))
			}
		}
	}

	place := func(c Cell) {
		for {
			if p := random(); w.TypeAt(p) == Empty {
				w.Set(p, c)
				return
			}
		}
	}
	for range area / cellsPerCracked {
		place(NewCell(Cracked, 1+r.IntN(MaxCrackedDurability)))
	}
	for range area / 90 { // 색상 블록마다 같은 색 칸을 하나씩 둔다
		color := r.IntN(ColorCount)
		place(NewCell(Color, color))
		place(NewCell(Goal, color))
	}
}

// resize 는 있던 청크를 그대로 두고 빈 청크를 더한다.
func (w *World) resize(widthChunks, heightChunks int) {
	chunks := make([]*Chunk, 0, widthChunks*heightChunks)
	for cy := range heightChunks {
		for cx := range widthChunks {
			if w.HasChunk(cx, cy) {
				chunks = append(chunks, w.Chunk(cx, cy))
			} else {
				chunks = append(chunks, NewChunk(cx, cy))
			}
		}
	}
	w.widthChunks, w.heightChunks, w.chunks = widthChunks, heightChunks, chunks
}
