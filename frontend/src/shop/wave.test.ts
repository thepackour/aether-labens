import { expect, it } from 'vitest'
import { hexToRgb, mixWave, wavePath } from './wave'

it('두 파동 사이를 끊김 없이 잇는다', () => {
  const a = { waves: 2, rgb: hexToRgb('#ff0000') }
  const b = { waves: 8, rgb: hexToRgb('#0000ff') }
  expect(mixWave(a, b, 0)).toEqual(a)
  expect(mixWave(a, b, 0.5).waves).toBeCloseTo(4)
  expect(mixWave(a, b, 1).waves).toBeCloseTo(8)
  expect(mixWave(a, b, 1).rgb).toEqual([0, 0, 255])
})

it('양 끝은 가운데 높이에서 시작하고 끝난다', () => {
  const d = wavePath(3, 1, 100, 20)
  expect(d.startsWith('M0.0 10.00')).toBe(true)
  expect(d.endsWith('L100.0 10.00')).toBe(true)
})
