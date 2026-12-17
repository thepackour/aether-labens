package world

// javaRandom 은 java.util.Random 과 똑같은 수열을 낸다.
// Spring Boot 버전과 같은 시드에서 같은 맵이 나오게 하려고 쓴다.
type javaRandom struct{ seed int64 }

const (
	jrMultiplier = 0x5DEECE66D
	jrAddend     = 0xB
	jrMask       = (int64(1) << 48) - 1
)

func newJavaRandom(seed int64) *javaRandom {
	return &javaRandom{seed: (seed ^ jrMultiplier) & jrMask}
}

func (r *javaRandom) next(bits uint) int32 {
	r.seed = (r.seed*jrMultiplier + jrAddend) & jrMask
	return int32(uint64(r.seed) >> (48 - bits))
}

func (r *javaRandom) nextInt(bound int) int {
	if bound <= 0 {
		panic("bound must be positive")
	}
	b := int32(bound)
	rv := r.next(31)
	m := b - 1
	if b&m == 0 {
		return int(int32((int64(b) * int64(rv)) >> 31))
	}
	u := rv
	for {
		rv = u % b
		if u-rv+m >= 0 { // int32 오버플로가 없으면 받아들인다
			break
		}
		u = r.next(31)
	}
	return int(rv)
}

func (r *javaRandom) nextBoolean() bool { return r.next(1) != 0 }
