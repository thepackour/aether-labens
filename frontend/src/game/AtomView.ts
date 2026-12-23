import { Container, Graphics, Text } from 'pixi.js'
import { atomOf } from './atom'

const NUCLEUS_RADIUS = 6
/** 껍질이 늘어도 한 칸(반지름 16) 안에 들어오도록 바깥 반지름을 정해 둔다 */
const OUTER_RADIUS = [11, 13.5, 15, 15.5]
const FIRST_SHELL_RADIUS = 9
const UPGRADE_MS = 700

/** 플레이어 캐릭터: 원소 기호가 적힌 핵과, 껍질을 도는 전자. */
export class AtomView {
  readonly root = new Container()
  private body = new Container()
  private shells: Container[] = []
  private wave = new Graphics()
  private atomicNumber = 0
  private upgradeStart: number | null = null

  constructor(
    private readonly color: number,
    private readonly isMe: boolean,
    score: number,
  ) {
    this.wave.circle(0, 0, 16).stroke({ width: 2.5, color }).circle(0, 0, 16).fill({ color, alpha: 0.2 })
    this.wave.blendMode = 'add'
    this.wave.visible = false
    this.root.addChild(this.wave, this.body)
    this.build(score)
  }

  /** 점수가 바뀌었을 때. 원소가 올라가면 now 부터 업그레이드 연출을 한다. */
  setScore(score: number, now: number) {
    const before = this.atomicNumber
    if (atomOf(score).number === before) return
    this.build(score)
    if (this.atomicNumber > before) this.upgradeStart = now
  }

  update(t: number) {
    this.shells.forEach((shell, i) => {
      // 안쪽 껍질일수록 빠르게, 이웃 껍질끼리는 반대로 돈다
      shell.rotation = ((i % 2 ? -1 : 1) * t * 0.0026) / (1 + i * 0.6)
    })
    if (this.upgradeStart === null) return
    const k = (t - this.upgradeStart) / UPGRADE_MS
    if (k >= 1) {
      this.upgradeStart = null
      this.wave.visible = false
      this.body.scale.set(1)
      return
    }
    this.wave.visible = true
    this.wave.scale.set(0.6 + 2.6 * (1 - (1 - k) ** 3))
    this.wave.alpha = (1 - k) ** 2
    this.body.scale.set(1 + 0.5 * Math.sin(k * Math.PI) * (1 - k))
  }

  private build(score: number) {
    const atom = atomOf(score)
    this.atomicNumber = atom.number
    for (const child of this.body.removeChildren()) child.destroy({ children: true })

    const outer = OUTER_RADIUS[atom.shells.length - 1]
    const glow = new Graphics().circle(0, 0, outer + 2).fill({ color: this.color, alpha: 0.16 })
    glow.circle(0, 0, NUCLEUS_RADIUS + 2.5).fill({ color: this.color, alpha: 0.35 })
    glow.blendMode = 'add'
    this.body.addChild(glow)

    // 내 캐릭터는 궤도와 전자를 흰색으로 그려 구분한다
    const orbitColor = this.isMe ? 0xffffff : this.color
    this.shells = atom.shells.map((electrons, i) => {
      const steps = atom.shells.length - 1
      const radius = steps === 0 ? outer : FIRST_SHELL_RADIUS + ((outer - FIRST_SHELL_RADIUS) * i) / steps
      const shell = new Container()
      const orbit = new Graphics().circle(0, 0, radius).stroke({ width: 0.8, color: orbitColor, alpha: this.isMe ? 0.6 : 0.45 })
      const halo = new Graphics()
      const dots = new Graphics()
      halo.blendMode = 'add'
      const size = atom.shells.length > 2 ? 1.3 : 1.8
      for (let e = 0; e < electrons; e++) {
        const a = (e / electrons) * Math.PI * 2
        const x = Math.cos(a) * radius
        const y = Math.sin(a) * radius
        halo.circle(x, y, size * 2).fill({ color: this.color, alpha: 0.45 })
        dots.circle(x, y, size).fill(this.isMe ? 0xffffff : mixWhite(this.color, 0.55))
      }
      shell.addChild(orbit, halo, dots)
      this.body.addChild(shell)
      return shell
    })

    const nucleus = new Graphics()
      .circle(0, 0, NUCLEUS_RADIUS)
      .fill(this.color)
      .circle(-1.8, -2, 2.4)
      .fill({ color: 0xffffff, alpha: 0.35 })
    const symbol = new Text({
      text: atom.symbol,
      resolution: 6,
      style: { fill: 0x12071f, fontSize: atom.symbol.length > 1 ? 7 : 8.5, fontFamily: 'system-ui, sans-serif', fontWeight: '800' },
    })
    symbol.anchor.set(0.5)
    this.body.addChild(nucleus, symbol)
  }
}

function mixWhite(color: number, amount: number): number {
  const mix = (shift: number) => {
    const c = (color >> shift) & 0xff
    return Math.round(c + (255 - c) * amount) << shift
  }
  return mix(16) | mix(8) | mix(0)
}
