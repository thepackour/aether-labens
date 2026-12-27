import { expect, it } from 'vitest'
import { exitEase } from './exitEase'

it('나가는 속도는 1/x 모양으로 줄고, 끝에서도 멈추지 않는다', () => {
  const speed = (k: number) => (exitEase(k + 1e-6) - exitEase(k)) / 1e-6
  expect(exitEase(0)).toBe(0)
  expect(exitEase(1)).toBeCloseTo(1)
  // 1/(1 + 100k): k 가 0.01 이면 절반, 0.09 면 1/10
  expect(speed(0.01) / speed(0)).toBeCloseTo(1 / 2, 2)
  expect(speed(0.09) / speed(0)).toBeCloseTo(1 / 10, 2)
  expect(speed(1)).toBeGreaterThan(0)
})
