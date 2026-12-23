import { describe, expect, it } from 'vitest'
import { blocksIn, frontVisibility, shapeSize, type ParallaxLayerSpec } from './parallax'

const layer: ParallaxLayerSpec = { depth: 2, spacing: 6, density: 0.5, seed: 7 }

describe('패럴랙스 블록', () => {
  it('보는 영역이 달라져도 같은 자리에는 같은 블록이 있다', () => {
    const wide = new Map(blocksIn(layer, { x0: -60, y0: -60, x1: 60, y1: 60 }).map((b) => [b.key, b]))
    const narrow = blocksIn(layer, { x0: -10, y0: -10, x1: 10, y1: 10 })
    expect(narrow.length).toBeGreaterThan(0)
    for (const b of narrow) expect(wide.get(b.key)).toEqual(b)
  })

  it('밀도만큼 고르게 놓이고 서로 겹치지 않는다', () => {
    const blocks = blocksIn(layer, { x0: -300, y0: -300, x1: 299, y1: 299 })
    expect(blocks.length / 100 ** 2).toBeCloseTo(0.5, 1)
    for (const b of blocks) {
      const [gx, gy] = b.key.split(',').map(Number)
      const { w, h } = shapeSize(b.shape)
      expect(b.x).toBeGreaterThanOrEqual(gx * 6)
      expect(b.y).toBeGreaterThanOrEqual(gy * 6)
      expect(b.x + w).toBeLessThanOrEqual((gx + 1) * 6)
      expect(b.y + h).toBeLessThanOrEqual((gy + 1) * 6)
    }
  })

  it('앞쪽 블록은 화면 가운데에서 보이지 않는다', () => {
    expect(frontVisibility(0)).toBe(0)
    expect(frontVisibility(0.3)).toBe(0)
    expect(frontVisibility(1)).toBe(1)
  })
})
