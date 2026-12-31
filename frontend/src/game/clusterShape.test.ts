import { describe, expect, it } from 'vitest'
import { OUTLINE, RESONANCE_MS, ringAlpha, RINGS, rotate, SHARDS } from './clusterShape'

describe('클러스터 윤곽', () => {
  it('모든 결정의 끝을 지난다', () => {
    for (const [tilt, length] of SHARDS) {
      const tip = rotate([0, -length], tilt)
      expect(Math.min(...OUTLINE.map(([x, y]) => Math.hypot(x - tip[0], y - tip[1])))).toBeLessThan(0.05)
    }
  })

  it('꼭짓점만 남기고 옆 칸으로 거의 넘어가지 않는다', () => {
    expect(OUTLINE.length).toBeLessThan(60)
    for (const p of OUTLINE) expect(Math.max(...p.map(Math.abs))).toBeLessThan(17)
  })
})

describe('색 칸의 공명', () => {
  it('바깥 윤곽부터 차례로 가장 밝아진다', () => {
    const brightest = RINGS.map((_, ring) => {
      const times = Array.from({ length: 200 }, (_, i) => (i / 200) * RESONANCE_MS)
      return times.reduce((best, t) => (ringAlpha(ring, t) > ringAlpha(ring, best) ? t : best))
    })
    expect(brightest).toEqual([...brightest].sort((a, b) => a - b))
    expect(new Set(brightest).size).toBe(RINGS.length)
  })

  it('가장 어두울 때도 보이고 1을 넘지 않는다', () => {
    RINGS.forEach(({ low }, ring) => {
      for (let t = 0; t < RESONANCE_MS; t += 20) {
        expect(ringAlpha(ring, t)).toBeGreaterThanOrEqual(low)
        expect(ringAlpha(ring, t)).toBeLessThanOrEqual(1)
      }
    })
  })
})
