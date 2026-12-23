import type { Point } from '../api/types'

/** 카메라 반경을 화면 비율만큼 늘려 주는 한계. 서버(player/items.go 의 maxAspect)와 같아야 한다. */
const MAX_ASPECT = 2.5

/**
 * 화면 가운데에서 가장자리까지의 칸 수. 카메라 반경은 화면의 짧은 쪽 기준이라,
 * 긴 쪽으로는 비율(aspect = 가로/세로)만큼 더 보인다.
 */
export function viewHalf(radius: number, aspect: number): Point {
  const a = aspect > 0 ? Math.min(MAX_ASPECT, Math.max(1 / MAX_ASPECT, aspect)) : 1
  const half = radius + 0.5
  return { x: half * Math.max(1, a), y: half * Math.max(1, 1 / a) }
}

/** 화면에 조금이라도 보이는 칸인지. 서버의 Player.OnScreen 과 같은 계산이다. */
export function onScreen(cell: Point, me: Point, radius: number, aspect: number): boolean {
  const half = viewHalf(radius, aspect)
  return Math.abs(cell.x - me.x) < half.x + 0.5 && Math.abs(cell.y - me.y) < half.y + 0.5
}
