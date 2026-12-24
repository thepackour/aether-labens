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
	Occupied(p world.Point) bool // 다른 플레이어처럼, 부술 수는 없고 앞에서 멈춰야 하는 칸
	HasCrystal(p world.Point) bool
	Goal(p world.Point) (color int, ok bool) // 색 칸이면 그 색 번호
}

type SlideResult struct {
	Start, End world.Point
	Passed     []world.Point
	Hit        *world.Point // 부딪힌 단단한 칸. 플레이어 앞에서 멈췄으면 nil
	Scored     bool         // 색상 블록이 같은 색 칸(End)에 들어갔는지
}

func (r SlideResult) Moved() bool { return r.Start != r.End }

// Slide 는 플레이어가 무언가에 부딪힐 때까지 미끄러진 결과다. 재화와 색 칸은 그냥 지나간다.
func Slide(b Board, start world.Point, d Direction) SlideResult {
	current := start
	passed := []world.Point{}
	for {
		next := current.Offset(d.DX, d.DY)
		// 이벤트 구역 바로 밖의 금 간 블록은 부딪힌 것이 아니므로 Occupied 를 먼저 본다
		if b.Occupied(next) {
			return SlideResult{Start: start, End: current, Passed: passed}
		}
		if b.Solid(next) {
			return SlideResult{Start: start, End: current, Passed: passed, Hit: &next}
		}
		current = next
		passed = append(passed, current)
	}
}

// SlideBlock 은 색상 블록이 미끄러진 결과다. 같은 색 칸을 만나면 그 안에 들어가고,
// 재화와 다른 색 칸 앞에서는 멈춘다(덮어써서 없애지 않게).
func SlideBlock(b Board, start world.Point, d Direction, color int) SlideResult {
	r := SlideResult{Start: start, End: start}
	for {
		next := r.End.Offset(d.DX, d.DY)
		if b.Solid(next) {
			r.Hit = &next
			return r
		}
		if b.Occupied(next) || b.HasCrystal(next) {
			return r
		}
		if goal, ok := b.Goal(next); ok {
			if goal == color {
				r.End = next
				r.Scored = true
			}
			return r
		}
		r.End = next
	}
}
