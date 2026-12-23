import { describe, expect, it } from 'vitest'
import { atomOf, atomicNumberOf, MAX_ATOMIC_NUMBER, scoreFor } from './atom'

describe('atom', () => {
  it('수소로 시작해 경계 점수에 닿는 순간 다음 원소가 된다', () => {
    expect(atomOf(0).name).toBe('수소')
    expect(atomOf(4).name).toBe('수소')
    expect(atomOf(5).name).toBe('헬륨')
    expect(atomOf(9).name).toBe('헬륨')
    expect(atomOf(10).name).toBe('리튬')
  })

  it('업그레이드 경계는 매번 두 배로 늘어난다', () => {
    expect([1, 2, 3, 4, 5, 6].map(scoreFor)).toEqual([0, 5, 10, 20, 40, 80])
    for (let n = 2; n < MAX_ATOMIC_NUMBER; n++) expect(scoreFor(n + 1)).toBe(scoreFor(n) * 2)
  })

  it('전자 수는 원자 번호와 같고 안쪽 껍질부터 찬다', () => {
    for (let n = 1; n <= MAX_ATOMIC_NUMBER; n++) {
      expect(atomOf(scoreFor(n)).shells.reduce((a, b) => a + b, 0)).toBe(n)
    }
    expect(atomOf(scoreFor(3)).shells).toEqual([2, 1])
    expect(atomOf(scoreFor(20)).shells).toEqual([2, 8, 8, 2])
  })

  it('마지막 원소에서는 더 올라가지 않는다', () => {
    expect(atomicNumberOf(Number.MAX_SAFE_INTEGER)).toBe(MAX_ATOMIC_NUMBER)
    expect(atomOf(Number.MAX_SAFE_INTEGER).next).toBeNull()
  })
})
