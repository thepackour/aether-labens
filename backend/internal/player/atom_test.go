package player

import "testing"

func TestAtomicNumber(t *testing.T) {
	for score, want := range map[int]int{0: 1, 4: 1, 5: 2, 9: 2, 10: 3, 20: 4, 1_310_719: 19, 1_310_720: 20, 9_999_999: 20} {
		if got := AtomicNumber(score); got != want {
			t.Errorf("score %d: %d, want %d", score, got, want)
		}
	}
}
