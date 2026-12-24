import type { Point } from '../api/types'

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/** 창이 가리지 않는 가장 넓은 쪽(위·아래·왼쪽·오른쪽)의 가운데. 화면 크기에 대한 비율(0~1)이다. */
export function freeFocus(panel: Rect, width: number, height: number): Point {
  const sides = [
    { area: panel.left * height, x: panel.left / 2, y: height / 2 },
    { area: (width - panel.right) * height, x: (panel.right + width) / 2, y: height / 2 },
    { area: panel.top * width, x: width / 2, y: panel.top / 2 },
    { area: (height - panel.bottom) * width, x: width / 2, y: (panel.bottom + height) / 2 },
  ]
  const best = sides.reduce((a, b) => (b.area > a.area ? b : a))
  return { x: best.x / width, y: best.y / height }
}
