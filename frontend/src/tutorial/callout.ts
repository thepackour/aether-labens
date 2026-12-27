import type { Point } from '../api/types'

/**
 * slant 는 테두리에서 비스듬히 뻗은 선의 가로, 세로 길이. flat 은 꺾인 뒤의 가로선. gap 은 선 끝과 글자 사이.
 * 좁은 화면에서는 글자 자리가 모자라 선을 줄인다.
 */
const WIDE = { slant: 26, flat: 30, gap: 12 }
const NARROW = { slant: 18, flat: 14, gap: 8 }
const NARROW_WIDTH = 600
const MARGIN = 12

export interface Callout {
  /** 테두리에서 시작해 한 번 꺾이는 선 */
  line: [Point, Point, Point]
  /** 글자 상자의 왼쪽 위 */
  label: Point
  side: Side
}
/** 글자가 놓이는 쪽. 가로 1 은 오른쪽, 세로 -1 은 위 */
export type Side = readonly [1 | -1, 1 | -1]

const SIDES: readonly Side[] = [
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
]

/**
 * 가리킬 것을 감싼 테두리에서 선을 뽑아 옆에 글자를 놓는다. 오른쪽 위가 기본이고,
 * 화면을 벗어나거나 캐릭터를 가리면 다른 쪽을 쓴다.
 * target.edge 는 가운데에서 선이 시작하는 곳까지의 가로, 세로 거리.
 * prefer 는 지금 쓰는 쪽. 괜찮으면 그대로 두어, 움직이는 동안 글자가 이리저리 옮겨 다니지 않게 한다.
 */
export function placeCallout(
  target: Point & { edge: number },
  label: { w: number; h: number },
  screen: { w: number; h: number },
  player: Point & { r: number },
  prefer: Side | null,
): Callout {
  const { slant, flat, gap } = screen.w < NARROW_WIDTH ? NARROW : WIDE
  let best: Callout | null = null
  let bestCost = Infinity
  for (const side of prefer ? [prefer, ...SIDES] : SIDES) {
    const [sx, sy] = side
    const start = { x: target.x + sx * target.edge, y: target.y + sy * target.edge }
    const bend = { x: start.x + sx * slant, y: start.y + sy * slant }
    const end = { x: bend.x + sx * flat, y: bend.y }
    const x = sx > 0 ? end.x + gap : end.x - gap - label.w
    const y = end.y - label.h / 2
    const over =
      Math.max(0, MARGIN - x) +
      Math.max(0, x + label.w + MARGIN - screen.w) +
      Math.max(0, MARGIN - y) +
      Math.max(0, y + label.h + MARGIN - screen.h)
    const dx = Math.max(x - player.x, 0, player.x - (x + label.w))
    const dy = Math.max(y - player.y, 0, player.y - (y + label.h))
    const cost = over + Math.max(0, player.r - Math.hypot(dx, dy))
    if (cost < bestCost) {
      bestCost = cost
      // 그래도 모자라면 가로선을 줄여 글자를 화면 안에 둔다
      const inside = Math.max(MARGIN, Math.min(x, screen.w - MARGIN - label.w))
      best = { line: [start, bend, { x: end.x + inside - x, y: end.y }], label: { x: inside, y }, side }
    }
  }
  return best!
}
