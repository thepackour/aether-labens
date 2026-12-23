import { describe, expect, it } from 'vitest'
import { atomOf, MAX_ATOMIC_NUMBER, scoreFor } from './atom'
import { packNucleons } from './nucleus'

describe('packNucleons', () => {
  it('핵자가 하나면 가운데에 있다', () => {
    expect(packNucleons(1)).toEqual({ positions: [{ x: 0, y: 0, z: 0 }], extent: 1 })
  })

  it('모든 원소에서 핵자가 서로 붙어 있으면서 크게 겹치지 않는다', () => {
    for (let n = 2; n <= MAX_ATOMIC_NUMBER; n++) {
      const { positions } = packNucleons(n + atomOf(scoreFor(n)).neutrons)
      positions.forEach((p, i) => {
        const nearest = Math.min(
          ...positions.filter((_, j) => j !== i).map((q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)),
        )
        expect(nearest).toBeGreaterThan(1.5)
        expect(nearest).toBeLessThan(2.1)
      })
    }
  })
})
