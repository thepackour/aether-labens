import { Container, Graphics } from 'pixi.js'
import { atomOf, MAX_ATOMIC_NUMBER } from './atom'
import { packNucleons, type Vec3 } from './nucleus'

const NEUTRON_COLOR = 0xb4aecb
const UPGRADE_MS = 700

interface Nucleon {
  view: Graphics
  at: Vec3
}

/** 플레이어 캐릭터: 양성자(플레이어 색)와 중성자(회색)가 뭉친 원자핵. 천천히 구른다. */
export class AtomView {
  readonly root = new Container()
  private body = new Container()
  private cluster = new Container({ sortableChildren: true })
  private glow = new Graphics()
  private wave = new Graphics()
  private nucleons: Nucleon[] = []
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
    this.glow.blendMode = 'add'
    this.body.addChild(this.glow, this.cluster)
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
    this.tumble(t)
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
    const { number, neutrons } = atomOf(score)
    this.atomicNumber = number
    for (const child of this.cluster.removeChildren()) child.destroy()

    const total = number + neutrons
    // 원소가 무거울수록 커지되 한 칸(반지름 16) 안에 들어온다
    const size = number === 1 ? 7.5 : 11.5 + (4 * (number - 2)) / (MAX_ATOMIC_NUMBER - 2)
    const { positions, extent } = packNucleons(total)
    const r = size / extent

    this.nucleons = positions.map((p, i) => {
      // 양성자와 중성자를 고르게 섞는다
      const isProton = Math.floor(((i + 1) * number) / total) > Math.floor((i * number) / total)
      const view = new Graphics()
        .circle(0, 0, r)
        .fill(isProton ? this.color : NEUTRON_COLOR)
        .stroke({ width: Math.max(0.5, r * 0.16), color: 0x12071f, alpha: 0.75, alignment: 1 })
        .circle(-r * 0.3, -r * 0.34, r * 0.34)
        .fill({ color: 0xffffff, alpha: 0.5 })
      this.cluster.addChild(view)
      return { view, at: { x: p.x * r, y: p.y * r, z: p.z * r } }
    })

    // 원판처럼 보이지 않게 여러 겹으로 부드럽게 번지는 빛. 내 캐릭터는 더 밝다.
    const layers = 14
    const alpha = (this.isMe ? 0.5 : 0.25) / layers
    this.glow.clear()
    for (let i = 1; i <= layers; i++) {
      this.glow.circle(0, 0, ((size + 7) * i) / layers).fill({ color: this.color, alpha })
    }
    this.tumble(0)
  }

  private tumble(t: number) {
    const a = t * 0.0009
    const b = t * 0.0006
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
    for (const { view, at } of this.nucleons) {
      const x = at.x * ca + at.z * sa
      const z1 = at.z * ca - at.x * sa
      view.position.set(x, at.y * cb - z1 * sb)
      const z = at.y * sb + z1 * cb
      view.zIndex = z
      // 뒤쪽 핵자는 어둡게 해서 입체로 보이게 한다
      const shade = Math.round(255 * Math.min(1, 0.92 + z * 0.03))
      view.tint = (shade << 16) | (shade << 8) | shade
    }
  }
}
