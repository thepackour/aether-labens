import { describe, expect, it } from 'vitest'
import { freeFocus } from './focus'

describe('freeFocus', () => {
  it('넓은 화면에서는 창 옆의 가운데', () => {
    expect(freeFocus({ left: 100, top: 200, right: 500, bottom: 600 }, 1300, 800)).toEqual({ x: 900 / 1300, y: 0.5 })
  })
  it('세로로 긴 화면에서는 창 위의 가운데', () => {
    expect(freeFocus({ left: 16, top: 400, right: 374, bottom: 828 }, 390, 844)).toEqual({ x: 0.5, y: 200 / 844 })
  })
})
