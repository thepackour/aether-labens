import { Container, Graphics } from 'pixi.js'

/** 렌즈 안에서 반사된 빛 조각. at 은 빛나는 블록(0)에서 화면 가운데(1)를 지나는 직선 위의 자리다. */
const GHOSTS = [
  { at: 0.35, r: 7, alpha: 0.16 },
  { at: 0.62, r: 13, alpha: 0.09 },
  { at: 0.8, r: 4, alpha: 0.2 },
  { at: 1.35, r: 20, alpha: 0.06 },
]

/** 자외선으로 빛나는 색상 블록 하나의 렌즈 플레어. 모양은 한 번만 그리고 매 프레임 옮기기만 한다. */
export class FlareView {
  readonly root = new Container()
  private light = new Container()
  private rays = new Graphics()
  private ghosts: { view: Graphics; at: number }[] = []
  private phase = Math.random() * 1000

  constructor(color: number) {
    const halo = new Graphics()
    for (let i = 12; i >= 1; i--) halo.circle(0, 0, 5 * i).fill({ color: i < 4 ? 0xffffff : color, alpha: i < 4 ? 0.14 : 0.035 })
    const streak = new Graphics()
    for (const [w, h, alpha] of [[120, 3, 0.1], [84, 2.2, 0.18], [46, 1.6, 0.4]]) {
      streak.poly([-w, 0, 0, -h, w, 0, 0, h]).fill({ color: 0xdff6ff, alpha })
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.26
      const len = i % 2 ? 26 : 38
      const [c, s] = [Math.cos(a), Math.sin(a)]
      this.rays.poly([c * len, s * len, -s * 1.5, c * 1.5, s * 1.5, -c * 1.5]).fill({ color: 0xffffff, alpha: 0.35 })
    }
    this.light.addChild(halo, this.rays, streak)
    this.root.addChild(this.light)
    for (const { at, r, alpha } of GHOSTS) {
      const hexagon = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r]).flat()
      const view = new Graphics().poly(hexagon).fill({ color, alpha }).stroke({ width: 1, color, alpha: alpha * 1.5 })
      this.ghosts.push({ view, at })
      this.root.addChild(view)
    }
    for (const g of [halo, streak, this.rays, ...this.ghosts.map((v) => v.view)]) g.blendMode = 'add'
  }

  /** (x, y) 는 블록 가운데, (cx, cy) 는 화면 가운데. 모두 월드 좌표. */
  update(t: number, x: number, y: number, cx: number, cy: number) {
    this.light.position.set(x, y)
    this.light.scale.set(1 + 0.12 * Math.sin((t + this.phase) * 0.004))
    this.rays.rotation = (t + this.phase) * 0.00025
    for (const { view, at } of this.ghosts) view.position.set(x + (cx - x) * at, y + (cy - y) * at)
  }
}
