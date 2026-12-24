import { Container, Graphics } from 'pixi.js'
import type { Look } from '../api/types'
import { atomOf, MAX_ATOMIC_NUMBER } from './atom'
import { orbitsOf, type Orbit } from './electrons'
import { EffectView } from './EffectView'
import { lookColor, sameLook } from './look'
import { packNucleons, type Vec3 } from './nucleus'

export const NEUTRON_COLOR = 0xb4aecb
const UPGRADE_MS = 700
export const ELECTRON_COLOR = 0x8fe9ff
/** 비스듬히 본 궤도의 짧은 반지름 비율 */
const ORBIT_FLATNESS = 0.38

interface Electron {
  view: Graphics
  orbit: Orbit
  offset: number
}

interface Nucleon {
  view: Graphics
  at: Vec3
}

/** 플레이어 캐릭터: 양성자와 중성자가 뭉쳐 천천히 구르는 원자핵과 둘레의 전자. 색과 이펙트는 look 으로 바꾼다. */
export class AtomView {
  readonly root = new Container()
  /** 핵(0)의 앞뒤로 전자가 지나가게 zIndex 로 정렬한다 */
  private body = new Container({ sortableChildren: true })
  private orbits = new Graphics()
  private electrons: Electron[] = []
  private electronCount = 0
  private cluster = new Container({ sortableChildren: true })
  private glow = new Graphics()
  private wave = new Graphics()
  private nucleons: Nucleon[] = []
  private nucleonRadius = 0
  private atomicNumber = 0
  private upgradeStart: number | null = null
  /** 양성자와 빛의 색 */
  private color: number
  private effect: EffectView

  constructor(
    private readonly baseColor: number,
    private readonly isMe: boolean,
    private element: number,
    electrons: number,
    private look: Look,
  ) {
    this.color = lookColor(look.proton, baseColor)
    this.effect = new EffectView(look.effect, this.color)
    this.drawWave()
    this.wave.blendMode = 'add'
    this.wave.visible = false
    this.glow.blendMode = 'add'
    this.orbits.zIndex = -2
    this.glow.zIndex = -3
    this.body.addChild(this.glow, this.orbits, this.cluster)
    this.root.addChild(this.effect.root, this.wave, this.body)
    this.build()
    this.setElectrons(electrons)
  }

  /** 꾸미기로 모습이 바뀌었을 때 색과 이펙트를 다시 그린다. */
  setLook(look: Look) {
    if (sameLook(look, this.look)) return
    this.look = look
    this.color = lookColor(look.proton, this.baseColor)
    this.effect.root.destroy({ children: true })
    this.effect = new EffectView(look.effect, this.color)
    this.root.addChildAt(this.effect.root, 0)
    this.drawWave()
    this.build()
    this.drawElectrons()
  }

  private drawWave() {
    const { color } = this
    this.wave.clear().circle(0, 0, 16).stroke({ width: 2.5, color }).circle(0, 0, 16).fill({ color, alpha: 0.2 })
  }

  /** 원자가 차지하는 위쪽 높이. 이름표를 그 위에 둔다. */
  get top(): number {
    const outer = orbitsOf(this.electronCount).at(-1)
    return outer ? outer.radius : 14
  }

  setElectrons(count: number) {
    if (count === this.electronCount) return
    this.electronCount = count
    this.drawElectrons()
  }

  private drawElectrons() {
    const electronColor = lookColor(this.look.electron, ELECTRON_COLOR)
    const orbitColor = lookColor(this.look.orbit, ELECTRON_COLOR)
    for (const e of this.electrons) e.view.destroy()
    this.electrons = []
    this.orbits.clear()
    for (const orbit of orbitsOf(this.electronCount)) {
      const [c, s] = [Math.cos(orbit.tilt), Math.sin(orbit.tilt)]
      const ring: number[] = []
      for (let i = 0; i < 48; i++) {
        const [x, y] = [Math.cos((i / 24) * Math.PI) * orbit.radius, Math.sin((i / 24) * Math.PI) * orbit.radius * ORBIT_FLATNESS]
        ring.push(x * c - y * s, x * s + y * c)
      }
      this.orbits.poly(ring).stroke({ width: 0.8, color: orbitColor, alpha: this.look.orbit ? 0.65 : 0.3 })
      for (let i = 0; i < orbit.count; i++) {
        const view = new Graphics()
          .circle(0, 0, 4.5).fill({ color: electronColor, alpha: this.look.electron ? 0.3 : 0.12 })
          .circle(0, 0, 3).fill({ color: electronColor, alpha: this.look.electron ? 0.85 : 0.3 })
          .circle(0, 0, 1.7).fill(0xf2fdff)
        this.body.addChild(view)
        this.electrons.push({ view, orbit, offset: (i / orbit.count) * Math.PI * 2 })
      }
    }
    this.moveElectrons(0)
  }

  private moveElectrons(t: number) {
    for (const { view, orbit, offset } of this.electrons) {
      const a = t * orbit.speed + offset
      const [x, y] = [Math.cos(a) * orbit.radius, Math.sin(a) * orbit.radius * ORBIT_FLATNESS]
      const [c, s] = [Math.cos(orbit.tilt), Math.sin(orbit.tilt)]
      view.position.set(x * c - y * s, x * s + y * c)
      const depth = Math.sin(a) // 1 이면 가장 앞
      const z = depth > 0 ? 1 : -1
      if (view.zIndex !== z) view.zIndex = z
      view.scale.set(1 + depth * 0.18)
      view.alpha = 0.8 + depth * 0.2
    }
  }

  /** 지금 모습을 엑스레이 사진처럼 옅은 속과 밝은 윤곽으로만 그린 것. */
  xray(): Graphics {
    const g = new Graphics()
    for (const { view } of [...this.nucleons].sort((a, b) => a.view.zIndex - b.view.zIndex)) {
      g.circle(view.x, view.y, this.nucleonRadius)
        .fill({ color: 0xbcd4ff, alpha: 0.2 })
        .stroke({ width: 1, color: 0xe6f0ff, alpha: 0.9, alignment: 1 })
    }
    for (const { view } of this.electrons) g.circle(view.x, view.y, 1.7).fill({ color: 0xe6f0ff, alpha: 0.9 })
    return g
  }

  /** 원소가 올라가면 now 부터 업그레이드 연출을 한다. */
  setElement(element: number, now: number) {
    const before = this.atomicNumber
    if (element === before) return
    this.element = element
    this.build()
    if (this.atomicNumber > before) this.upgradeStart = now
  }

  update(t: number) {
    this.tumble(t)
    this.moveElectrons(t)
    this.effect.update(t)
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

  private build() {
    const { number, neutrons } = atomOf(this.element)
    const neutronColor = lookColor(this.look.neutron, NEUTRON_COLOR)
    this.atomicNumber = number
    for (const child of this.cluster.removeChildren()) child.destroy()

    const total = number + neutrons
    // 원소가 무거울수록 커지되 한 칸(반지름 16) 안에 들어온다
    const size = number === 1 ? 7.5 : 11.5 + (4 * (number - 2)) / (MAX_ATOMIC_NUMBER - 2)
    const { positions, extent } = packNucleons(total)
    const r = size / extent
    this.nucleonRadius = r

    this.nucleons = positions.map((p, i) => {
      // 양성자와 중성자를 고르게 섞는다
      const isProton = Math.floor(((i + 1) * number) / total) > Math.floor((i * number) / total)
      const view = new Graphics()
        .circle(0, 0, r)
        .fill(isProton ? this.color : neutronColor)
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
