import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { Point } from '../api/types'

/**
 * 이동 빛 이펙트. Vue Bits 의 Glow Cursor(ion 프리셋)처럼 움직이는 동안 빛이 쌓이고,
 * 멈추면 관성으로 앞으로 밀리며 조금 퍼졌다가 사라진다.
 *
 * - 빛은 출발 칸에서 도착 칸 사이에만 나온다.
 * - 경로 옆으로는 최대 한 칸까지만 퍼지고, 벽(막힌 칸)이 있으면 그 앞에서 잘린다.
 * - 가운데 빛줄기 양옆으로 훨씬 얇은 빛줄기 두 개가 y = 1/sin x, y = -1/sin x 모양으로 따라간다.
 */

export const GLOW = {
  color: 0x7ff3ff,
  secondary: 0x3a5bff,
  intensity: 1.6,
}

interface Particle {
  sprite: Sprite
  /** 경로 방향 좌표(px, 출발 칸 중심이 0) */
  s: number
  /** 경로에 수직인 좌표(px) */
  u: number
  vs: number
  vu: number
  age: number
  life: number
  size: number
  hot: boolean
}

interface Mover {
  x: number
  y: number
}

let glowTexture: Texture | null = null

/** 가운데가 밝고 가장자리로 부드럽게 사라지는 원. 모든 입자가 같이 쓴다. */
function getGlowTexture(): Texture {
  if (glowTexture) return glowTexture
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  glowTexture = Texture.from(canvas)
  return glowTexture
}

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5

function mixColor(a: number, b: number, k: number): number {
  const r = ((a >> 16) & 0xff) + (((b >> 16) & 0xff) - ((a >> 16) & 0xff)) * k
  const g = ((a >> 8) & 0xff) + (((b >> 8) & 0xff) - ((a >> 8) & 0xff)) * k
  const bl = (a & 0xff) + ((b & 0xff) - (a & 0xff)) * k
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl)
}

export class GlowTrail {
  readonly root = new Container()
  private particles: Particle[] = []
  private readonly dir: Point
  private readonly normal: Point
  private readonly length: number
  /** 경로 칸마다 옆으로 비어 있는 폭(px, 중심선에서). 0번이 출발 칸. */
  private readonly sideMax: { pos: number[]; neg: number[] }
  private readonly halfPeriods: number
  /** 얇은 곡선 두 줄의 빛 세기. 경로를 따라 잘게 나눈 칸마다 0~1. */
  private strandEnergy: Float32Array
  private readonly strandStep: number
  /** 멈춘 뒤 곡선 빛이 앞으로 밀리는 속도(px/ms) */
  private strandFlow = 0
  private readonly strands = new Graphics()
  private lastHead = 0
  private lastTime: number | null = null
  private moving = true

  constructor(
    private readonly from: Point,
    to: Point,
    private readonly tile: number,
    isBlocked: (x: number, y: number) => boolean,
  ) {
    const cells = Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
    this.dir = { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) }
    this.normal = { x: -this.dir.y, y: this.dir.x }
    this.length = cells * tile
    this.halfPeriods = Math.max(1, Math.round(cells / 3))
    this.root.blendMode = 'add'

    // 경로 칸 + 옆으로 최대 한 칸(벽이 아니면)만 보이게 가린다.
    const BAND = 1
    const mask = new Graphics()
    const pos: number[] = []
    const neg: number[] = []
    const half = tile / 2
    for (let i = 0; i <= cells; i++) {
      const cx = from.x + this.dir.x * i
      const cy = from.y + this.dir.y * i
      let p = 0
      while (p < BAND && !isBlocked(cx + this.normal.x * (p + 1), cy + this.normal.y * (p + 1))) p++
      let n = 0
      while (n < BAND && !isBlocked(cx - this.normal.x * (n + 1), cy - this.normal.y * (n + 1))) n++
      pos.push(half + p * tile)
      neg.push(half + n * tile)
      // 셀 단위 직사각형(월드 좌표)
      const a = this.toWorld(i * tile - half, -(half + n * tile))
      const b = this.toWorld(i * tile + half, half + p * tile)
      mask.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    }
    mask.fill(0xffffff)
    this.sideMax = { pos, neg }
    this.strandStep = tile / 6
    this.strandEnergy = new Float32Array(Math.ceil((this.length + tile * 0.45) / this.strandStep) + 1)
    this.root.addChild(mask, this.strands)
    this.root.mask = mask
  }

  /** 이동이 끝났음을 알린다. 이후엔 새 빛을 만들지 않고 남은 빛만 관성으로 퍼진다. */
  stop(head: Mover) {
    if (!this.moving) return
    this.emitUntil(this.headOf(head), 0.6)
    this.moving = false
    this.strandFlow = 0.12
    // 도착 지점에 빛이 한 번 더 몰렸다가 벽 앞에서 쌓인다
    for (let i = 0; i < 6; i++) this.spawn(this.length - Math.random() * this.tile * 0.5, 0.3 + Math.random() * 0.3, false)
  }

  /** @return 계속 그려야 하면 true */
  update(now: number, head: Mover | null): boolean {
    const dt = this.lastTime === null ? 16 : Math.min(50, now - this.lastTime)
    this.lastTime = now
    if (this.moving && head) {
      const s = this.headOf(head)
      const speed = dt > 0 ? Math.max(0, s - this.lastHead) / dt : 0
      this.emitUntil(s, speed)
    }

    const T = this.tile
    const friction = Math.exp(-dt / 230)
    const minS = -T * 0.3
    const maxS = this.length + T * 0.42
    const alive: Particle[] = []
    for (const p of this.particles) {
      p.age += dt
      if (p.age >= p.life) {
        p.sprite.destroy()
        continue
      }
      p.s += p.vs * dt
      p.u += p.vu * dt
      p.vs *= friction
      p.vu *= friction
      if (p.s < minS) {
        p.s = minS
        p.vs = 0
      } else if (p.s > maxS) {
        p.s = maxS
        p.vs = 0
      }
      const lim = this.sideLimit(p.s, p.u >= 0 ? 1 : -1) - T * 0.18
      if (Math.abs(p.u) > lim) {
        p.u = Math.sign(p.u) * lim
        p.vu = 0
      }

      const k = p.age / p.life
      const fresh = 1 - k
      const fadeIn = Math.min(1, p.age / 50)
      let tint = mixColor(GLOW.secondary, GLOW.color, Math.pow(fresh, 0.6))
      if (p.hot) tint = mixColor(tint, 0xffffff, fresh * 0.85)
      const w = this.toWorld(p.s, p.u)
      p.sprite.position.set(w.x, w.y)
      p.sprite.tint = tint
      p.sprite.alpha = Math.min(1, fadeIn * Math.pow(fresh, 1.4) * 0.26 * GLOW.intensity * (p.hot ? 1.4 : 1))
      // 관성으로 퍼지면서 조금씩 커진다. 경로 방향으로 길쭉하게.
      const grow = 1 + 0.9 * k
      const len = (p.size * grow * (1.35 + Math.min(1.2, Math.abs(p.vs) * 2))) / 64
      const wid = (p.size * grow) / 64
      p.sprite.scale.set(this.dir.x !== 0 ? len : wid, this.dir.x !== 0 ? wid : len)
      alive.push(p)
    }
    this.particles = alive
    const strandsLit = this.updateStrands(dt)
    if (!this.moving && alive.length === 0 && !strandsLit) {
      this.root.destroy({ children: true })
      return false
    }
    return true
  }

  destroy() {
    if (!this.root.destroyed) this.root.destroy({ children: true })
    this.particles = []
  }

  // ------------------------------------------------------------ 내부

  private headOf(m: Mover): number {
    return Math.max(0, Math.min(this.length, ((m.x - this.from.x) * this.dir.x + (m.y - this.from.y) * this.dir.y) * this.tile))
  }

  private emitUntil(s: number, speed: number) {
    const T = this.tile
    if (s <= this.lastHead) return
    const span = s - this.lastHead
    const count = Math.max(1, Math.round((span / T) * 9))
    for (let i = 0; i < count; i++) this.spawn(this.lastHead + Math.random() * span, speed, i % 3 === 0)
    const e = this.strandEnergy
    const a = Math.floor(this.lastHead / this.strandStep)
    const b = Math.min(e.length - 1, Math.ceil(s / this.strandStep))
    for (let i = a; i <= b; i++) e[i] = 1
    this.lastHead = s
  }

  private spawn(s: number, speed: number, hot: boolean) {
    const T = this.tile
    const sprite = new Sprite(getGlowTexture())
    sprite.anchor.set(0.5)
    sprite.alpha = 0
    this.root.addChildAt(sprite, 1)
    this.particles.push({
      sprite,
      s,
      u: gauss() * T * 0.08,
      // 이동 속도의 일부를 이어받아 멈춘 뒤에도 앞으로 밀린다
      vs: speed * (0.12 + Math.random() * 0.3),
      vu: gauss() * 0.006,
      age: 0,
      life: 750 + Math.random() * 550,
      size: T * (hot ? 0.45 : 0.75) * (0.8 + Math.random() * 0.4),
      hot,
    })
  }

  /** 1/sin x, -1/sin x 곡선 두 줄. 가운데 빛과 같은 색·같은 잔상으로, 훨씬 얇게. @return 아직 빛이 남았으면 true */
  private updateStrands(dt: number): boolean {
    const e = this.strandEnergy
    const step = this.strandStep
    const decay = Math.exp(-dt / 380)
    // 멈춘 뒤엔 관성으로 조금 앞으로 흐른다
    if (this.strandFlow > 0.001) {
      const shift = (this.strandFlow * dt) / step
      for (let i = e.length - 1; i >= 0; i--) {
        const src = i - shift
        const i0 = Math.floor(src)
        const f = src - i0
        const v0 = i0 >= 0 ? e[i0] : 0
        const v1 = i0 + 1 >= 0 && i0 + 1 < e.length ? e[i0 + 1] : 0
        e[i] = Math.max(e[i] * 0.6, v0 * (1 - f) + v1 * f)
      }
      this.strandFlow *= Math.exp(-dt / 200)
    }
    let lit = false
    for (let i = 0; i < e.length; i++) {
      e[i] *= decay
      if (e[i] < 0.01) e[i] = 0
      else lit = true
    }

    const g = this.strands
    g.clear()
    if (!lit) return false
    for (const side of [1, -1] as const) {
      for (let i = 0; i + 1 < e.length; i++) {
        const k = (e[i] + e[i + 1]) / 2
        if (k <= 0) continue
        const s0 = i * step
        const s1 = (i + 1) * step
        const a = this.toWorld(s0, side * this.strandOffset(s0, side))
        const b = this.toWorld(s1, side * this.strandOffset(s1, side))
        const tint = mixColor(GLOW.secondary, GLOW.color, Math.pow(k, 0.6))
        const alpha = Math.min(1, k * 0.4 * GLOW.intensity)
        g.moveTo(a.x, a.y).lineTo(b.x, b.y)
        g.stroke({ width: 5, color: tint, alpha: alpha * 0.25, cap: 'round' })
        g.moveTo(a.x, a.y).lineTo(b.x, b.y)
        g.stroke({ width: 1.4, color: mixColor(tint, 0xffffff, k * 0.5), alpha, cap: 'round' })
      }
    }
    return true
  }

  /** 1/sin x 곡선. 끝으로 갈수록 무한히 벌어지므로 비어 있는 폭에서 자른다. */
  private strandOffset(s: number, side: 1 | -1): number {
    const T = this.tile
    const x = (Math.PI * this.halfPeriods * Math.min(this.length, Math.max(0, s))) / Math.max(1, this.length)
    const sin = Math.abs(Math.sin(x))
    const raw = (T * 0.3) / Math.max(sin, 0.01)
    return Math.min(raw, T * 0.95, this.sideLimit(s, side) - T * 0.08)
  }

  private sideLimit(s: number, side: 1 | -1): number {
    const i = Math.max(0, Math.min(this.sideMax.pos.length - 1, Math.round(s / this.tile)))
    return side > 0 ? this.sideMax.pos[i] : this.sideMax.neg[i]
  }

  private toWorld(s: number, u: number): Point {
    const T = this.tile
    return {
      x: (this.from.x + 0.5) * T + this.dir.x * s + this.normal.x * u,
      y: (this.from.y + 0.5) * T + this.dir.y * s + this.normal.y * u,
    }
  }
}
