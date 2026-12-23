import { expect, it } from 'vitest'
import { onScreen } from './screenView'

const me = { x: 40, y: 40 }
const see = (dx: number, dy: number, aspect: number) => onScreen({ x: 40 + dx, y: 40 + dy }, me, 10, aspect)

it('정사각형 화면에서는 카메라 반경까지 보인다', () => {
  expect([see(10, -10, 1), see(11, 0, 1), see(0, 11, 1)]).toEqual([true, false, false])
})

it('세로 화면에서는 위아래로, 가로 화면에서는 양옆으로 더 보인다', () => {
  // 10.5칸의 두 배인 21칸까지 보이고, 가장자리에 걸친 칸도 들어간다
  expect([see(0, 21, 0.5), see(0, -21, 0.5), see(0, 22, 0.5), see(11, 0, 0.5)]).toEqual([true, true, false, false])
  expect([see(21, 0, 2), see(-21, 0, 2), see(22, 0, 2), see(0, 11, 2)]).toEqual([true, true, false, false])
})

it('비율은 2.5배까지만 인정한다', () => {
  expect([see(0, 26, 0.01), see(0, 27, 0.01)]).toEqual([true, false])
})
