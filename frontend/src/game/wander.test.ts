import { describe, expect, it } from 'vitest'
import { Wander } from './wander'

/** 결과가 늘 같은 난수 */
function seeded() {
  let s = 7
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

describe('Wander', () => {
  it('맵 안에서 천천히, 멈추지 않고 떠돈다', () => {
    const w = new Wander({ x: 48, y: 48 }, 96, 96, undefined, seeded())
    let travelled = 0
    for (let i = 0; i < 10 * 60 * 20; i++) {
      const from = w.at
      const to = w.step(50)
      const moved = Math.hypot(to.x - from.x, to.y - from.y)
      expect(moved).toBeLessThan(0.07) // 한 걸음(0.05초)에 튀지 않는다
      travelled += moved
      expect(Math.min(to.x, to.y)).toBeGreaterThanOrEqual(12)
      expect(Math.max(to.x, to.y)).toBeLessThanOrEqual(84)
    }
    expect(travelled).toBeGreaterThan(400)
  })

  it('볼 만한 곳이 있으면 찾아가서 그 둘레를 떠돈다', () => {
    const spot = { x: 80, y: 20 }
    const w = new Wander({ x: 20, y: 80 }, 96, 96, () => spot, seeded())
    for (let i = 0; i < 5 * 60 * 20; i++) {
      const p = w.step(50)
      if (i > 2 * 60 * 20) expect(Math.hypot(p.x - spot.x, p.y - spot.y)).toBeLessThan(22)
    }
  })
})
