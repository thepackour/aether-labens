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
  private targets: Graphics[]
  private side: number

  constructor(private readonly event: ZoneEvent, tile: number) {
    this.side = event.size * tile
    this.root.position.set(event.x * tile, event.y * tile)
    const { side } = this
    this.area
      .rect(0, 0, side, side)
      .fill({ color: Palette.zone, alpha: 0.07 })
      // 진행 중에는 참가자를 막는 벽이라 또렷하게 그린다
      .stroke(event.phase !== 'gathering' ? { width: 3, color: Palette.zone, alpha: 0.7 } : { width: 2, color: Palette.zone, alpha: 0.3 })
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
    this.targets = event.targets.map((target) => {
      const g = new Graphics()
      const r = tile * 0.4
      // 누군가 멈춰 있는 발판은 채워서 그린다
      if (target.held) g.roundRect(-r, -r, r * 2, r * 2, tile * 0.16).fill({ color: Palette.target, alpha: 0.55 })
      g.roundRect(-r, -r, r * 2, r * 2, tile * 0.16)
        .fill({ color: Palette.target, alpha: 0.16 })
        .stroke({ width: 3, color: Palette.target })
        .circle(0, 0, tile * 0.13)
        .fill({ color: Palette.target })
      g.position.set((target.x - event.x + 0.5) * tile, (target.y - event.y + 0.5) * tile)
      return g
    })
    this.root.addChild(this.area, ...this.waves, this.border, ...this.targets)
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
    for (const g of this.targets) g.scale.set(1 + 0.08 * Math.sin(t / 260))
    if (this.event.phase !== 'gathering') return
    this.waves.forEach((w, i) => {
      const k = (t / 4200 + i / this.waves.length) % 1
      w.scale.set(k)
      w.alpha = 0.6 * (1 - k)
    })
  }
}
