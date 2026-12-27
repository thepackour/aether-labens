import { expect, it } from 'vitest'
import { placeCallout } from './callout'

const screen = { w: 400, h: 800 }
const label = { w: 130, h: 24 }
const player = { x: 200, y: 400, r: 14 }

it('글자는 기본으로 오른쪽 위에 놓이고, 선은 테두리에서 시작한다', () => {
  const { side, line, label: at } = placeCallout({ x: 200, y: 460, edge: 10 }, label, screen, { ...player, y: 300 }, null)
  expect(side).toEqual([1, -1])
  expect(line[0]).toEqual({ x: 210, y: 450 })
  expect(line[1].y).toBe(line[2].y)
  expect(at.x).toBeGreaterThan(line[2].x)
})

it('오른쪽에 자리가 없으면 왼쪽에 놓는다', () => {
  expect(placeCallout({ x: 330, y: 400, edge: 10 }, label, screen, player, null).side).toEqual([-1, -1])
})

it('휴대폰에서 캐릭터 바로 옆을 가리켜도 화면을 벗어나지 않는다', () => {
  const phone = { w: 390, h: 664 }
  const wide = { w: 144, h: 68 }
  for (let dx = -3; dx <= 3; dx++) {
    const target = { x: 195 + dx * 18.6, y: 332, edge: 12 }
    const { label: at } = placeCallout(target, wide, phone, { x: 195, y: 332, r: 18.6 }, null)
    expect(at.x).toBeGreaterThanOrEqual(12)
    expect(at.x + wide.w).toBeLessThanOrEqual(phone.w - 12)
  }
})

it('캐릭터를 가리면 다른 쪽에 놓는다', () => {
  expect(placeCallout({ x: 120, y: 433, edge: 10 }, label, screen, player, null).side).toEqual([1, 1])
})

it('지금 쓰는 쪽이 괜찮으면 옮기지 않는다', () => {
  expect(placeCallout({ x: 200, y: 460, edge: 10 }, label, screen, { ...player, y: 200 }, [-1, 1]).side).toEqual([-1, 1])
})
