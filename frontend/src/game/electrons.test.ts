import { expect, it } from 'vitest'
import { orbitsOf } from './electrons'

it('안쪽 껍질부터 2, 8, 8, 2개씩 채운다', () => {
  expect(orbitsOf(0)).toEqual([])
  expect(orbitsOf(1).map((o) => o.count)).toEqual([1])
  expect(orbitsOf(11).map((o) => o.count)).toEqual([2, 8, 1])
  expect(orbitsOf(20).map((o) => o.count)).toEqual([2, 8, 8, 2])
})
