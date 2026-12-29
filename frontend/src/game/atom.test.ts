import { describe, expect, it } from 'vitest'
import { atomOf, fusionProgress, MAX_ATOMIC_NUMBER } from './atom'

describe('atom', () => {
  it('원자 번호로 원소를 찾는다', () => {
    expect([1, 2, 3, 20].map((n) => atomOf(n).name)).toEqual(['수소', '헬륨', '리튬', '칼슘'])
  })

  it('양성자 수는 원자 번호와 같고 중성자 수는 흔한 동위원소를 따른다', () => {
    expect([1, 2, 3, 6, 20].map((n) => [atomOf(n).number, atomOf(n).neutrons])).toEqual([
      [1, 0], [2, 2], [3, 4], [6, 6], [20, 20],
    ])
  })

  it('범위를 벗어난 번호는 처음과 마지막 원소로 본다', () => {
    expect([0, MAX_ATOMIC_NUMBER + 1].map((n) => atomOf(n).symbol)).toEqual(['H', 'Ca'])
  })

  it('산 입자의 값과 가진 결정을 더해 핵융합까지 얼마나 모았는지 센다', () => {
    expect(fusionProgress({ crystals: 6, fusionPaid: 5, fusionCost: 22 })).toBe(0.5)
    expect(fusionProgress({ crystals: 99, fusionPaid: 0, fusionCost: 22 })).toBe(1)
    expect(fusionProgress({ crystals: 0, fusionPaid: 0, fusionCost: 0 })).toBe(1)
  })
})
