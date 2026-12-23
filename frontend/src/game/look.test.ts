import { expect, it } from 'vitest'
import { DEFAULT_LOOK, lookColor, lookCost, sameLook } from './look'

it('바꾸는 곳마다 1개가 들고 기본으로 되돌리는 것은 공짜다', () => {
  const now = { ...DEFAULT_LOOK, proton: 2, effect: 1 }
  expect(lookCost(DEFAULT_LOOK, now)).toBe(2)
  expect(lookCost(now, { ...now, proton: 3 })).toBe(1)
  expect(lookCost(now, { ...now, trail: 1 })).toBe(1)
  expect(lookCost(now, DEFAULT_LOOK)).toBe(0)
  expect(sameLook(now, { ...now })).toBe(true)
})

it('0 은 기본색이다', () => {
  expect(lookColor(0, 0x123456)).toBe(0x123456)
  expect(lookColor(1, 0x123456)).toBe(0xff4d5e)
})
