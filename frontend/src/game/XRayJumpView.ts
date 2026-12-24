import { Container, Graphics } from 'pixi.js'
import type { Point } from '../api/types'
import type { AtomView } from './AtomView'
import { Palette } from './palette'
import { jumpFrame, type JumpFrame } from './xrayJump'

/** X선 순간이동의 빛: 출발한 칸의 세로 빛줄기와 도착한 칸의 엑스레이 사진. */
export class XRayJumpView {
  readonly root = new Container()
  frame = jumpFrame(0)
  private beam = new Graphics()
  private photo = new Container()
  private scan = new Graphics()
  private outline: Graphics | null = null
  private half: number

  constructor(readonly from: Point, readonly to: Point, private readonly start: number, private readonly tile: number, atom: AtomView) {
    this.half = atom.top + 7
    for (const [w, h, alpha] of [[9, 30, 0.16], [4.5, 38, 0.3], [1.6, 46, 0.95]]) {
      this.beam.ellipse(0, 0, w, h).fill({ color: w < 2 ? 0xffffff : Palette.xray, alpha })
    }
    this.beam.blendMode = 'add'
    this.beam.position.set(...this.center(from))

    const { half } = this
    const plate = new Graphics()
      .roundRect(-half, -half, half * 2, half * 2, 4)
      .fill({ color: 0x0a1440, alpha: 0.88 })
      .stroke({ width: 1.2, color: Palette.xray, alpha: 0.9 })
    this.scan
      .rect(-half, -5, half * 2, 5).fill({ color: Palette.xray, alpha: 0.28 })
      .rect(-half, 0, half * 2, 1.4).fill({ color: 0xffffff, alpha: 0.9 })
    this.scan.blendMode = 'add'
    this.photo.addChild(plate, this.scan)
    this.photo.position.set(...this.center(to))
    this.root.addChild(this.beam, this.photo)
    this.draw()
  }

  update(t: number, atom: AtomView): JumpFrame {
    this.frame = jumpFrame(t - this.start)
    if (!this.frame.leaving && !this.outline) {
      this.outline = atom.xray()
      this.photo.addChildAt(this.outline, 1)
    }
    this.draw()
    return this.frame
  }

  destroy() {
    this.root.destroy({ children: true })
  }

  private center(p: Point): [number, number] {
    return [(p.x + 0.5) * this.tile, (p.y + 0.5) * this.tile]
  }

  private draw() {
    const { leaving, scaleX, scaleY, photo, scan } = this.frame
    // 캐릭터가 가늘어질수록 밝아지고, 사라진 뒤에는 곧 꺼진다
    this.beam.alpha = leaving ? 1 - scaleX : Math.max(0, 1 - scan * 3)
    this.beam.scale.set(leaving ? 1 : this.beam.alpha, scaleY / 2.4)
    this.photo.alpha = photo
    this.scan.y = -this.half + scan * this.half * 2
    this.scan.visible = scan < 1
  }
}
