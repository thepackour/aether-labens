package crystal

import (
	"math/rand/v2"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	// sampleStarts 는 이동을 미리 해 보는 출발점 수다.
	sampleStarts = 40
	// minReach 는 출발점 가운데 이만큼에서는 닿아야 줍기 쉬운 칸으로 본다.
	minReach = 0.8
	// minWays 는 그 칸을 지나는 길에 들어서는 방법의 최소 수다.
	minWays = 2
)

// easyCells 는 미끄러져서 어렵지 않게 지나갈 수 있는 빈칸이다. 큐 안에서 부른다.
//
// 무작위 출발점마다 네 방향으로 미끄러뜨리기를 새로 멈추는 칸이 없을 때까지 되풀이한다.
// 가로나 세로로 막힘없이 이어진 칸들을 길이라 하면, 길에 한 번 들어서면 양 끝을 오가며 그 길의 모든 칸을 지난다.
// 그래서 지나간 횟수가 아니라, 다른 방향으로 미끄러지다 멈춰서 그 길에 들어서는 칸이 몇 개인지를 센다.
//
// 금 간 블록과 색상 블록은 지금 자리에 있는 벽으로 보고, 플레이어와 이벤트 구역의 울타리는 없는 것으로 본다.
func easyCells(w *world.World) []world.Point {
	width, height := w.Width(), w.Height()
	open := make([]bool, width*height)
	var free []int
	for y := range height {
		for x := range width {
			if !w.TypeAt(world.Point{X: x, Y: y}).Solid() {
				open[y*width+x] = true
				free = append(free, y*width+x)
			}
		}
	}
	if len(free) == 0 {
		return nil
	}

	// 칸마다 가로(0)·세로(1) 길의 양 끝. 첫 칸의 번호로 길을 구별한다
	var first, last [2][]int
	for axis, step := range [2]int{1, width} {
		first[axis], last[axis] = make([]int, len(open)), make([]int, len(open))
		connected := func(a, b int) bool {
			return a >= 0 && b < len(open) && open[a] && open[b] && (axis == 1 || a/width == b/width)
		}
		for _, c := range free {
			if first[axis][c] = c; connected(c-step, c) {
				first[axis][c] = first[axis][c-step]
			}
		}
		for i := len(free) - 1; i >= 0; i-- {
			c := free[i]
			if last[axis][c] = c; connected(c, c+step) {
				last[axis][c] = last[axis][c+step]
			}
		}
	}

	reached := make([]int, len(open))
	ways := [2][]int{make([]int, len(open)), make([]int, len(open))} // 길의 첫 칸마다, 들어서는 칸 수
	counted := [2][]bool{make([]bool, len(open)), make([]bool, len(open))}
	for range sampleStarts {
		start := free[rand.IntN(len(free))]
		stopped := make([]bool, len(open))
		stopped[start] = true
		entered := [2][]bool{make([]bool, len(open)), make([]bool, len(open))}
		for queue := []int{start}; len(queue) > 0; {
			at := queue[0]
			queue = queue[1:]
			for axis := range 2 {
				entered[axis][first[axis][at]] = true
				for _, end := range [2]int{first[axis][at], last[axis][at]} {
					if end == at {
						continue
					}
					if other := 1 - axis; !counted[other][end] {
						counted[other][end] = true
						ways[other][first[other][end]]++
					}
					if !stopped[end] {
						stopped[end] = true
						queue = append(queue, end)
					}
				}
			}
		}
		for _, c := range free {
			// 길이가 1인 길은 지나갈 수 없다
			for axis := range 2 {
				if entered[axis][first[axis][c]] && first[axis][c] != last[axis][c] {
					reached[c]++
					break
				}
			}
		}
	}

	var out []world.Point
	for _, c := range free {
		n := 0
		for axis := range 2 {
			if first[axis][c] != last[axis][c] {
				n += ways[axis][first[axis][c]]
			}
		}
		p := world.Point{X: c % width, Y: c / width}
		if w.TypeAt(p) == world.Empty && float64(reached[c]) >= minReach*sampleStarts && n >= minWays {
			out = append(out, p)
		}
	}
	return out
}
