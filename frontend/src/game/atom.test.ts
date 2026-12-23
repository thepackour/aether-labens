import { describe, expect, it } from 'vitest'
import { atomOf, MAX_ATOMIC_NUMBER, scoreFor } from './atom'

describe('atom', () => {
  it('원자 번호로 원소를 찾는다', () => {
    expect([1, 2, 3, 20].map((n) => atomOf(n).name)).toEqual(['수소', '헬륨', '리튬', '칼슘'])
    expect(atomOf(2)).toMatchObject({ from: 5, next: 7 })
  })

  // 백엔드의 player/atom_test.go 와 같은 값이어야 한다
  it('핵융합에 필요한 점수는 1.3배씩 늘어난다', () => {
    expect(Array.from({ length: MAX_ATOMIC_NUMBER }, (_, i) => scoreFor(i + 1))).toEqual([
      0, 5, 7, 8, 11, 14, 19, 24, 31, 41, 53, 69, 90, 116, 151, 197, 256, 333, 433, 562,
    ])
  })

  it('양성자 수는 원자 번호와 같고 중성자 수는 흔한 동위원소를 따른다', () => {
    expect([1, 2, 3, 6, 20].map((n) => [atomOf(n).number, atomOf(n).neutrons])).toEqual([
      [1, 0], [2, 2], [3, 4], [6, 6], [20, 20],
    ])
  })

  it('마지막 원소 다음은 없다', () => {
    expect(atomOf(MAX_ATOMIC_NUMBER).next).toBeNull()
  })
})
