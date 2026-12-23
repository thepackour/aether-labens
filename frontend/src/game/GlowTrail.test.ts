import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GlowTrail } from './GlowTrail'

vi.mock('pixi.js', () => {
  class Container {
    destroyed = false
    addChild() {}
    setFromMatrix() {}
    destroy() {
      this.destroyed = true
    }
  }
  const Texture = { from: () => ({ destroyed: false, source: { update() {} }, destroy() {} }) }
  return { Container, Sprite: Container, Matrix: class {}, Texture }
})

const context = {
  createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
  clearRect() {},
  beginPath() {},
  moveTo() {},
  lineTo() {},
  stroke() {},
}

describe('GlowTrail', () => {
  beforeEach(() => vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) }))
  afterEach(() => vi.unstubAllGlobals())

  it('몇 칸을 움직이든 멈춘 뒤 끝나서 지워진다', () => {
    const alive: number[] = []
    for (let cells = 1; cells <= 40; cells++) {
      const to = { x: cells, y: 0 }
      const trail = new GlowTrail({ x: 0, y: 0 }, to, 32, () => false, true)
      trail.update(0, { x: 0, y: 0 })
      trail.stop(to)
      let running = true
      for (let now = 16; running && now < 6000; now += 16) running = trail.update(now, null)
      if (running) alive.push(cells)
    }
    expect(alive).toEqual([])
  })
})
