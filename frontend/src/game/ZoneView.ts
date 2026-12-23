import { Container, Graphics } from 'pixi.js'
import { Palette } from './palette'
import type { ZoneEvent } from './zoneEvent'

/** 구역 둘레를 k(0~1)만큼 위쪽 가운데부터 시계 방향으로 따라간 꺾은선 */
function perimeter(left: number, top: number, side: number, k: number): [number, number][] {
  const corners: [number, number][] = [
    [left + side / 2, top], [left + side, top], [left + side, top + side],
    [left, top + side], [left, top], [left + side / 2, top],
  ]
  const points = [corners[0]]
  let rest = side * 4 * k
  for (let i = 1; i < corners.length && rest > 0; i++) {
    const [ax, ay] = corners[i - 1]
    const [bx, by] = corners[i]
    const length = Math.abs(bx - ax) + Math.abs(by - ay)
    const part = Math.min(1, rest / length)
    points.push([ax + (bx - ax) * part, ay + (by - ay) * part])
    rest -= length
  }
  return points
}

/** 이벤트 구역: 남은 시간만큼 테두리가 줄어들고, 모으는 동안에는 가운데서 물결이 퍼진다. */
export class ZoneView {
  readonly root = new Container()
  private area = new Graphics()
  private border = new Graphics()
  private waves: Graphics[]
  private side: number

  constructor(private readonly event: ZoneEvent, tile: number) {
    this.side = event.size * tile
    this.root.position.set(event.x * tile, event.y * tile)
    const { side } = this
    this.area
      .rect(0, 0, side, side)
      .fill({ color: Palette.zone, alpha: 0.07 })
      // 진행 중에는 참가자를 막는 벽이라 또렷하게 그린다
      .stroke(event.phase === 'running' ? { width: 3, color: Palette.zone, alpha: 0.7 } : { width: 2, color: Palette.zone, alpha: 0.3 })
    this.waves = [0, 1, 2].map(() =>
      new Graphics()
        .rect(-side / 2, -side / 2, side, side)
        .stroke({ width: 5, color: Palette.zone, alpha: 0.5 }),
    )
    for (const w of this.waves) {
      w.position.set(side / 2, side / 2)
      w.blendMode = 'add'
      w.visible = event.phase === 'gathering'
    }
    this.root.addChild(this.area, ...this.waves, this.border)
  }

  /** t 는 연출용 시간, now 는 performance.now */
  update(t: number, now: number) {
    const left = Math.min(1, Math.max(0, (this.event.endsAt - now) / this.event.totalMs))
    const line = perimeter(0, 0, this.side, left).flat()
    this.border.clear()
    if (left > 0) {
      this.border.poly(line, false).stroke({ width: 12, color: Palette.zone, alpha: 0.2 })
      this.border.poly(line, false).stroke({ width: 4, color: Palette.zone })
    }
    if (this.event.phase !== 'gathering') return
    this.waves.forEach((w, i) => {
      const k = (t / 4200 + i / this.waves.length) % 1
      w.scale.set(k)
      w.alpha = 0.6 * (1 - k)
    })
  }
}
