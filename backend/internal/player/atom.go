package player

// 원자 번호 경계. 프론트의 game/atom.ts 와 값이 같아야 한다.
const (
	maxAtomicNumber = 20
	firstUpgrade    = 5 // 헬륨이 되는 점수. 그다음부터 두 배씩 커진다
)

// AtomicNumber 는 점수에 해당하는 원자 번호다. 중성 원자가 가질 수 있는 전자 수와 같다.
func AtomicNumber(score int) int {
	n := 1
	for need := firstUpgrade; n < maxAtomicNumber && score >= need; need *= 2 {
		n++
	}
	return n
}
