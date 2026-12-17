import { Container, Graphics, MeshRope, Point as PixiPoint, Texture } from 'pixi.js'
import type { Point } from '../api/types'

/**
 * 이동 빛 이펙트. Vue Bits 의 Glow Cursor(ion 프리셋)처럼 움직이는 동안 빛이 쌓이고,
 * 멈추면 관성으로 앞으로 조금 밀리며 퍼졌다가 사라진다.
 *
 * - 빛은 출발 칸에서 도착 칸 사이에만 나온다.
 * - 경로 옆으로는 최대 한 칸까지만 퍼지고, 벽(막힌 칸)이 있으면 그 앞에서 잘린다.
 * - 가운데 빛줄기 양옆으로 훨씬 얇은 같은 빛 두 줄이 y = sin x / x, y = -sin x / x 모양으로 따라간다.
 *   x = 0(가장 크게 벌어지는 곳)은 도착 지점이고, 출발 지점 쪽으로 갈수록 잦아든다.
 *
 * 경로를 잘게 나눈 칸마다 빛 세기(0~1)를 두고, 그 세기를 가로로 늘어선 텍스처 한 장에 그린다.
 * 가운데 빛과 양옆 곡선은 같은 텍스처를 쓰는 띠(MeshRope) 세 개라 이음매 없이 두께가 일정하다.
 */

export const GLOW = {
  color: 0x7ff3ff,
  secondary: 0x3a5bff,
  intensity: 1.6,
}

interface Mover {
  x: number
  y: number
}

/** 빛 텍스처 높이(단면 해상도) */
const PROFILE_H = 32

function mixColor(a: number, b: number, k: number): number {
  const r = ((a >> 16) & 0xff) + (((b >> 16) & 0xff) - ((a >> 16) & 0xff)) * k
  const g = ((a >> 8) & 0xff) + (((b >> 8) & 0xff) - ((a >> 8) & 0xff)) * k
  const bl = (a & 0xff) + ((b & 0xff) - (a & 0xff)) * k
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl)
}

export class GlowTrail {
  readonly root = new Container()
  private readonly dir: Point
  private readonly normal: Point
  private readonly length: number
  /** 경로 칸마다 옆으로 비어 있는 폭(px, 중심선에서). 0번이 출발 칸. */
  private readonly sideMax: { pos: number[]; neg: number[] }
  private readonly step: number
  /** 잘게 나눈 칸마다의 빛 세기 0~1 */
  private energy: Float32Array
  /** 세기를 그려 넣는 텍스처(가로 = 경로 방향, 세로 = 단면) */
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly image: ImageData
  private readonly texture: Texture
  /** 멈춘 뒤 빛이 앞으로 밀리는 속도(px/ms) */
  private flow = 0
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
      const a = this.toWorld(i * tile - half, -(half + n * tile))
      const b = this.toWorld(i * tile + half, half + p * tile)
      mask.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    }
    mask.fill(0xffffff)
    this.sideMax = { pos, neg }
    this.root.addChild(mask)
    this.root.mask = mask

    // 출발 칸 중심 ~ 도착 칸 끝(벽 앞)까지 잘게 나눈다
    this.step = tile / 8
    const bins = Math.ceil((this.length + tile * 0.45) / this.step)
    this.energy = new Float32Array(bins)
    this.canvas = document.createElement('canvas')
    this.canvas.width = bins
    this.canvas.height = PROFILE_H
    this.ctx = this.canvas.getContext('2d')!
    this.image = this.ctx.createImageData(bins, PROFILE_H)
    this.texture = Texture.from(this.canvas)

    const along = (offset: (s: number) => number) => {
      const pts: PixiPoint[] = []
      for (let i = 0; i <= bins; i++) {
        const sAt = i * this.step
        const w = this.toWorld(sAt, offset(sAt))
        pts.push(new PixiPoint(w.x, w.y))
      }
      return pts
    }
    // 가운데 빛
    this.root.addChild(new MeshRope({ texture: this.texture, points: along(() => 0), width: tile * 0.95 }))
    // 양옆 sin x / x, -sin x / x: 같은 빛을 훨씬 얇게
    for (const side of [1, -1] as const) {
      this.root.addChild(new MeshRope({ texture: this.texture, points: along((sAt) => this.strandOffset(sAt, side)), width: tile * 0.22 }))
    }
  }

  /** 이동이 끝났음을 알린다. 이후엔 새 빛을 만들지 않고 남은 빛만 관성으로 밀리며 사라진다. */
  stop(head: Mover) {
    if (!this.moving) return
    this.deposit(this.headOf(head))
    this.moving = false
    this.flow = 0.1
  }

  /** @return 계속 그려야 하면 true */
  update(now: number, head: Mover | null): boolean {
    const dt = this.lastTime === null ? 16 : Math.min(50, now - this.lastTime)
    this.lastTime = now
    if (this.moving && head) this.deposit(this.headOf(head))

    const e = this.energy
    // 멈춘 뒤엔 관성으로 빛이 앞으로 밀려 벽 앞에 쌓인다
    if (this.flow > 0.001) {
      const shift = (this.flow * dt) / this.step
      const next = new Float32Array(e.length)
      for (let i = 0; i < e.length; i++) {
        const src = i - shift
        const i0 = Math.floor(src)
        const f = src - i0
        const v0 = i0 >= 0 ? e[i0] : 0
        const v1 = i0 + 1 < e.length && i0 + 1 >= 0 ? e[i0 + 1] : 0
        next[i] = Math.max(e[i] * 0.7, v0 * (1 - f) + v1 * f)
      }
      this.energy = next
      this.flow *= Math.exp(-dt / 220)
    }
    const decay = Math.exp(-dt / 420)
    let lit = false
    for (let i = 0; i < this.energy.length; i++) {
      this.energy[i] *= decay
      if (this.energy[i] < 0.012) this.energy[i] = 0
      else lit = true
    }

    this.draw()
    if (!this.moving && !lit) {
      this.destroy()
      return false
    }
    return true
  }

  destroy() {
    if (!this.root.destroyed) this.root.destroy({ children: true })
    if (!this.texture.destroyed) this.texture.destroy(true)
  }

  // ------------------------------------------------------------ 내부

  private headOf(m: Mover): number {
    return Math.max(0, Math.min(this.length, ((m.x - this.from.x) * this.dir.x + (m.y - this.from.y) * this.dir.y) * this.tile))
  }

  private deposit(s: number) {
    const e = this.energy
    const a = Math.floor(this.lastHead / this.step)
    const b = Math.min(e.length - 1, Math.floor(s / this.step))
    for (let i = a; i <= b; i++) e[i] = 1
    this.lastHead = Math.max(this.lastHead, s)
  }

  /** 칸마다의 세기를 텍스처 열 하나로 그린다. 식을수록 색이 파랗게, 단면은 조금 넓게. */
  private draw() {
    const e = this.energy
    const data = this.image.data
    const W = e.length
    for (let i = 0; i < W; i++) {
      // 이웃 칸과 섞어 세기 경계가 계단처럼 보이지 않게
      const k = (e[Math.max(0, i - 1)] + 2 * e[i] + e[Math.min(W - 1, i + 1)]) / 4
      const tint = mixColor(GLOW.secondary, GLOW.color, Math.pow(k, 0.6))
      const r = (tint >> 16) & 0xff
      const g = (tint >> 8) & 0xff
      const b = tint & 0xff
      const spread = 9 - 4 * (1 - k)
      const amp = Math.min(1, k * 0.6 * GLOW.intensity)
      for (let y = 0; y < PROFILE_H; y++) {
        const d = Math.abs((y + 0.5) / PROFILE_H - 0.5) * 2 // 0 = 가운데, 1 = 가장자리
        const glow = Math.exp(-d * d * spread) * (1 - d * d)
        const core = Math.exp(-d * d * 70) * k // 갓 지나간 곳은 가운데가 하얗게 뜨겁다
        const o = (y * W + i) * 4
        data[o] = Math.min(255, r + (255 - r) * core)
        data[o + 1] = Math.min(255, g + (255 - g) * core)
        data[o + 2] = Math.min(255, b + (255 - b) * core)
        data[o + 3] = Math.round(255 * Math.min(1, amp * (glow * 0.8 + core * 0.6)))
      }
    }
    this.ctx.putImageData(this.image, 0, 0)
    this.texture.source.update()
  }

  /**
   * y = side * sin x / x. x = 0 은 도착 지점이고 출발 지점 쪽으로 갈수록 x 가 커진다.
   * 반대쪽으로 넘어가면 그쪽 벽 앞에서 잘린다.
   */
  private strandOffset(s: number, side: 1 | -1): number {
    const T = this.tile
    // 경로가 길면 물결도 길게: 경로 전체에 물결 서너 번
    const wavelength = Math.max(T * 2.6, this.length / 3.5)
    const x = (Math.max(0, this.length - s) / wavelength) * 2 * Math.PI
    const sinc = x < 1e-4 ? 1 : Math.sin(x) / x
    const u = side * T * 0.55 * sinc
    const lim = this.sideLimit(s, u >= 0 ? 1 : -1) - T * 0.1
    return Math.max(-lim, Math.min(lim, u))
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
