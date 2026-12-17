// Package movement 은 리코셰 로봇식 이동을 계산한다. 클라이언트는 방향만 보내고 결과는 서버가 정한다.
package movement

import (
	"strings"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

type Direction struct{ DX, DY int }

var directions = map[string]Direction{
	"UP": {0, -1}, "DOWN": {0, 1}, "LEFT": {-1, 0}, "RIGHT": {1, 0},
}

func ParseDirection(s string) (Direction, bool) {
	d, ok := directions[strings.ToUpper(strings.TrimSpace(s))]
	return d, ok
}

// Board 는 미끄러짐 계산에 필요한 맵 정보다.
type Board interface {
	Solid(p world.Point) bool    // 벽·블록·맵 밖처럼 들어갈 수 없는 칸
	Occupied(p world.Point) bool // 다른 플레이어가 서 있는 칸
	HasCrystal(p world.Point) bool
}

type SlideResult struct {
	Start, End world.Point
	Passed     []world.Point
	Hit        *world.Point // 부딪힌 단단한 칸. 플레이어 앞에서 멈췄으면 nil
}

func (r SlideResult) Moved() bool { return r.Start != r.End }

// Slide 는 무언가에 부딪힐 때까지 미끄러진다. stopBeforeCrystal 이면 재화 앞에서도 멈춘다(색상 블록용).
func Slide(b Board, start world.Point, d Direction, stopBeforeCrystal bool) SlideResult {
	current := start
	passed := []world.Point{}
	for {
		next := current.Offset(d.DX, d.DY)
		if b.Solid(next) {
			return SlideResult{Start: start, End: current, Passed: passed, Hit: &next}
		}
		if b.Occupied(next) || (stopBeforeCrystal && b.HasCrystal(next)) {
			return SlideResult{Start: start, End: current, Passed: passed}
		}
		current = next
		passed = append(passed, current)
	}
}
