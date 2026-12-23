import { Container, Matrix, MeshRope, Point as PixiPoint, Sprite, Texture } from 'pixi.js'
import type { Point } from '../api/types'

/**
 * 이동 빛 이펙트. Vue Bits 의 Glow Cursor(ion 프리셋)처럼 움직이는 동안 빛이 쌓이고,
 * 멈추면 관성으로 앞으로 밀리며 퍼졌다가 사라진다.
 *
 * 가운데 빛은 경로 주변의 작은 2D 격자 위에서 흐른다(빛 세기 + 갓 지나간 열기).
 * - 움직이는 방향으로 흘러가다가 벽(막힌 칸)을 만나면 넘어가지 못하고 튕겨 나와 반대로 흐르며, 일부는 옆으로 퍼진다.
 * - 벽에 가까울수록 빛이 서서히 옅어져, 벽에 닿기 전에 사그라든다(벽에서 끊겨 보이지 않게).
 * - 옆으로 천천히 번지기도 하지만, 경로에서 멀어질수록 빨리 사라져 너무 넓게 퍼지지 않는다.
 * - 빛은 출발 지점에서 도착 지점까지 남는다. 칼로 자른 듯한 경계는 없다.
 *
 * 양옆으로는 훨씬 얇은 같은 빛 두 줄이 y = sin x / x, y = -sin x / x 모양으로 따라간다.
 * x = 0(가장 크게 벌어지는 곳)은 출발 지점이고 끝으로 갈수록 잦아든다. 벽이 가까우면 부드럽게 휘어 비켜 간다.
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

/** 얇은 곡선 빛 텍스처 높이(단면 해상도) */
const PROFILE_H = 32

function mixColor(a: number, b: number, k: number): number {
  const r = ((a >> 16) & 0xff) + (((b >> 16) & 0xff) - ((a >> 16) & 0xff)) * k
  const g = ((a >> 8) & 0xff) + (((b >> 8) & 0xff) - ((a >> 8) & 0xff)) * k
  const bl = (a & 0xff) + ((b & 0xff) - (a & 0xff)) * k
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl)
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 격자에 얹은 텍스처 한 장. 그릴 때마다 픽셀을 새로 채운다. */
class CanvasTexture {
  readonly canvas = document.createElement('canvas')
  readonly ctx: CanvasRenderingContext2D
  readonly image: ImageData
  readonly texture: Texture

  constructor(w: number, h: number) {
    this.canvas.width = w
    this.canvas.height = h
    this.ctx = this.canvas.getContext('2d')!
    this.image = this.ctx.createImageData(w, h)
    this.texture = Texture.from(this.canvas)
  }

  flush() {
    this.ctx.putImageData(this.image, 0, 0)
    this.texture.source.update()
  }

  destroy() {
    if (!this.texture.destroyed) this.texture.destroy(true)
  }
}

export class GlowTrail {
  readonly root = new Container()
  private readonly dir: Point
  private readonly normal: Point
  private readonly length: number
  private moving = true
  private lastHead = 0
  private lastTime: number | null = null
  /** 관성으로 빛이 앞으로 흐르는 속도(px/ms) */
  private flow = 0

  // ---- 가운데 빛 격자. i = 경로 방향, j = 옆 방향
  private readonly h: number
  private readonly nx: number
  private readonly ny: number
  private readonly s0: number
  private readonly u0: number
  private readonly solid: Uint8Array
  /** 경로에서 멀리 떨어진 칸일수록 빛이 빨리 사라지게 하는 추가 감쇠(1/ms) */
  private readonly fade: Float32Array
  /** 벽에서 떨어진 정도(0 = 벽에 붙음, 1 = 충분히 멂). 그릴 때 빛 세기에 곱한다. */
  private readonly wallFade: Float32Array
  /** 앞으로 흐르는 빛 / 벽에 튕겨 뒤로 흐르는 빛 */
  private energy: Float32Array
  private energyB: Float32Array
  private heat: Float32Array
  private heatB: Float32Array
  private readonly field: CanvasTexture

  // ---- 양옆 얇은 곡선
  private readonly step: number
  private strandEnergy: Float32Array
  private strandEnergyB: Float32Array
  /** 두 곡선은 벽과의 거리가 달라 텍스처를 따로 쓴다 */
  private readonly strandTex: [CanvasTexture, CanvasTexture]
  private readonly strandWallFade: [Float32Array, Float32Array]

  constructor(
    private readonly from: Point,
    to: Point,
    private readonly tile: number,
    private readonly isBlocked: (x: number, y: number) => boolean,
  ) {
    const T = tile
    const cells = Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
    this.dir = { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) }
    this.normal = { x: -this.dir.y, y: this.dir.x }
    this.length = cells * T
    this.root.blendMode = 'add'

    // 격자: 출발 칸 뒤 한 칸 ~ 도착 칸 앞 한 칸, 옆으로 두 칸씩
    this.h = T / 6
    this.s0 = -T * 1.5
    this.u0 = -T * 2.5
    this.nx = Math.ceil((this.length + T * 3) / this.h)
    this.ny = Math.ceil((T * 5) / this.h)
    const n = this.nx * this.ny
    this.solid = new Uint8Array(n)
    this.fade = new Float32Array(n)
    this.wallFade = new Float32Array(n)
    this.energy = new Float32Array(n)
    this.energyB = new Float32Array(n)
    this.heat = new Float32Array(n)
    this.heatB = new Float32Array(n)
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const s = this.s0 + (i + 0.5) * this.h
        const u = this.u0 + (j + 0.5) * this.h
        const k = j * this.nx + i
        this.solid[k] = this.blockedAt(s, u) ? 1 : 0
        // 경로 옆 0.7칸, 출발 지점 뒤, 도착 지점 앞을 벗어나면 점점 빨리 사라진다
        const side = smoothstep(T * 0.7, T * 2.2, Math.abs(u))
        const back = smoothstep(-T * 0.2, -T * 1.3, s)
        const ahead = smoothstep(this.length + T * 0.2, this.length + T * 1.3, s)
        this.fade[k] = Math.max(side, back, ahead) * 0.03
      }
    }
    this.computeWallFade()
    this.field = new CanvasTexture(this.nx, this.ny)
    const sprite = new Sprite(this.field.texture)
    const origin = this.toWorld(this.s0, this.u0)
    // 텍스처의 가로(i)는 경로 방향, 세로(j)는 옆 방향(normal)
    sprite.setFromMatrix(
      new Matrix(this.dir.x * this.h, this.dir.y * this.h, this.normal.x * this.h, this.normal.y * this.h, origin.x, origin.y),
    )
    this.root.addChild(sprite)

    // 양옆 곡선
    this.step = T / 8
    const bins = Math.ceil((this.length + T * 0.45) / this.step)
    this.strandEnergy = new Float32Array(bins)
    this.strandEnergyB = new Float32Array(bins)
    this.strandTex = [new CanvasTexture(bins, PROFILE_H), new CanvasTexture(bins, PROFILE_H)]
    this.strandWallFade = [new Float32Array(bins), new Float32Array(bins)]
    const limits = this.strandLimits(bins)
    for (const [n, side] of [[0, 1], [1, -1]] as const) {
      const pts: PixiPoint[] = []
      for (let i = 0; i <= bins; i++) {
        const s = i * this.step
        const u = this.strandOffset(s, side, limits.pos[Math.min(i, bins - 1)], limits.neg[Math.min(i, bins - 1)])
        const w = this.toWorld(s, u)
        pts.push(new PixiPoint(w.x, w.y))
        if (i < bins) this.strandWallFade[n][i] = this.wallFadeAt(s, u)
      }
      this.root.addChild(new MeshRope({ texture: this.strandTex[n].texture, points: pts, width: T * 0.22 }))
    }
  }

  /** 이동이 끝났음을 알린다. 이후엔 새 빛을 만들지 않고 남은 빛만 관성으로 밀리며 사라진다. */
  stop(head: Mover) {
    if (!this.moving) return
    this.deposit(this.headOf(head))
    this.moving = false
    this.flow = Math.max(this.flow, 0.9)
  }

  /** @return 계속 그려야 하면 true */
  update(now: number, head: Mover | null): boolean {
    const dt = this.lastTime === null ? 16 : Math.min(50, now - this.lastTime)
    this.lastTime = now
    if (this.moving && head) {
      const s = this.headOf(head)
      // 움직이는 속도의 일부가 빛의 관성이 된다
      if (dt > 0) this.flow = Math.max(this.flow * 0.8, ((s - this.lastHead) / dt) * 0.3)
      this.deposit(s)
    }

    this.stepField(dt)
    this.stepStrands(dt)
    this.flow *= Math.exp(-dt / (this.moving ? 400 : 280))

    const lit = this.drawField() | this.drawStrands()
    if (!this.moving && !lit) {
      this.destroy()
      return false
    }
    return true
  }

  destroy() {
    if (!this.root.destroyed) this.root.destroy({ children: true })
    this.field.destroy()
    for (const t of this.strandTex) t.destroy()
  }

  // ------------------------------------------------------------ 가운데 빛

  private deposit(s: number) {
    const T = this.tile
    const { h, nx, ny } = this
    const a = Math.max(0, Math.floor((this.lastHead - this.s0) / h))
    const b = Math.min(nx - 1, Math.floor((s - this.s0) / h))
    const sigma = T * 0.17
    for (let i = a; i <= b; i++) {
      for (let j = 0; j < ny; j++) {
        const k = j * nx + i
        if (this.solid[k]) continue
        const u = this.u0 + (j + 0.5) * h
        const g = Math.exp(-(u * u) / (2 * sigma * sigma))
        if (g < 0.01) continue
        this.energy[k] = Math.max(this.energy[k], g)
        this.heat[k] = Math.max(this.heat[k], g)
      }
    }
    const e = this.strandEnergy
    const sa = Math.floor(this.lastHead / this.step)
    const sb = Math.min(e.length - 1, Math.floor(s / this.step))
    for (let i = sa; i <= sb; i++) e[i] = 1
    this.lastHead = Math.max(this.lastHead, s)
  }

  /** 흐름(관성) → 번짐 → 사라짐. 벽 칸으로는 빛이 들어가지 않는다. */
  private stepField(dt: number) {
    const { nx, ny, solid } = this
    // 1) 관성: 앞으로 흐르다 벽에 막히면 튕겨 나와 뒤로 흐른다
    const move = (this.flow * dt) / this.h
    if (move > 0.002) {
      const subs = Math.ceil(move / 0.45)
      const f = move / subs
      for (let n = 0; n < subs; n++) {
        ;[this.energy, this.energyB] = this.advect(this.energy, this.energyB, f)
        ;[this.heat, this.heatB] = this.advect(this.heat, this.heatB, f)
      }
    }
    // 2) 천천히 번짐
    this.energy = this.diffuse(this.energy, 0.1 * dt * 0.016)
    this.energyB = this.diffuse(this.energyB, 0.1 * dt * 0.016)
    // 3) 사라짐
    const eDecay = 1 / 420
    const hDecay = 1 / 150
    for (let k = 0; k < nx * ny; k++) {
      if (solid[k]) continue
      const ek = Math.exp(-dt * (eDecay + this.fade[k]))
      const hk = Math.exp(-dt * (hDecay + this.fade[k]))
      this.energy[k] *= ek
      this.energyB[k] *= ek
      this.heat[k] *= hk
      this.heatB[k] *= hk
    }
  }

  /**
   * 앞(+i)으로 흐르는 빛과 뒤(-i)로 흐르는 빛을 한 칸씩 옮긴다.
   * 앞이 벽이면 대부분 튕겨 뒤로 흐르는 빛이 되고, 나머지는 옆으로 퍼진다. 뒤로 흐르는 빛은 조금 느리다.
   */
  private advect(fwd: Float32Array, back: Float32Array, f: number): [Float32Array, Float32Array] {
    const { nx, ny, solid } = this
    const BOUNCE = 0.75
    const outF = fwd.slice()
    const outB = back.slice()
    const fb = f * 0.7
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i
        if (solid[k]) continue
        const v = fwd[k]
        if (v > 1e-4) {
          const m = v * f
          if (i + 1 < nx && !solid[k + 1]) {
            outF[k] -= m
            outF[k + 1] += m
          } else {
            // 벽에 부딪힘: 튕겨 나오고, 남은 일부는 열린 옆쪽으로
            outF[k] -= m
            outB[k] += m * BOUNCE
            const rest = m * (1 - BOUNCE)
            const up = j + 1 < ny && !solid[k + nx]
            const down = j - 1 >= 0 && !solid[k - nx]
            const sides = (up ? 1 : 0) + (down ? 1 : 0)
            if (sides === 0) outB[k] += rest
            if (up) outF[k + nx] += rest / sides
            if (down) outF[k - nx] += rest / sides
          }
        }
        const w = back[k]
        if (w > 1e-4) {
          const m = w * fb
          if (i - 1 >= 0 && !solid[k - 1]) {
            outB[k] -= m
            outB[k - 1] += m
          } else {
            outB[k] -= m
            outF[k] += m * BOUNCE
          }
        }
      }
    }
    return [outF, outB]
  }

  private diffuse(src: Float32Array, rate: number): Float32Array {
    const { nx, ny, solid } = this
    const out = src.slice()
    const r = Math.min(0.2, rate)
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i
        if (solid[k]) continue
        let acc = 0
        if (i > 0 && !solid[k - 1]) acc += src[k - 1] - src[k]
        if (i + 1 < nx && !solid[k + 1]) acc += src[k + 1] - src[k]
        if (j > 0 && !solid[k - nx]) acc += src[k - nx] - src[k]
        if (j + 1 < ny && !solid[k + nx]) acc += src[k + nx] - src[k]
        out[k] = src[k] + r * acc
      }
    }
    return out
  }

  /** @return 빛이 남아 있으면 1 */
  private drawField(): number {
    const { nx, ny } = this
    const data = this.field.image.data
    let lit = 0
    for (let k = 0; k < nx * ny; k++) {
      const e = this.energy[k] + this.energyB[k]
      const o = k * 4
      if (e < 0.01) {
        data[o + 3] = 0
        continue
      }
      lit = 1
      const hh = Math.min(e, this.heat[k] + this.heatB[k])
      const fresh = hh / e
      const tint = mixColor(GLOW.secondary, GLOW.color, fresh)
      const white = Math.min(1, hh * hh * 0.55)
      const r = (tint >> 16) & 0xff
      const g = (tint >> 8) & 0xff
      const b = tint & 0xff
      data[o] = r + (255 - r) * white
      data[o + 1] = g + (255 - g) * white
      data[o + 2] = b + (255 - b) * white
      data[o + 3] = Math.round(255 * (1 - Math.exp(-e * GLOW.intensity * 0.9)) * this.wallFade[k])
    }
    this.field.flush()
    return lit
  }

  // ------------------------------------------------------------ 양옆 곡선

  private stepStrands(dt: number) {
    // 가운데 빛과 같이: 앞으로 흐르다 도착 지점 끝에서 튕겨 뒤로 흐른다
    const move = (this.flow * dt) / this.step
    if (!this.moving && move > 0.002) {
      const subs = Math.ceil(move / 0.45)
      const f = move / subs
      for (let n = 0; n < subs; n++) {
        const e = this.strandEnergy
        const eb = this.strandEnergyB
        const outF = e.slice()
        const outB = eb.slice()
        const last = e.length - 1
        for (let i = 0; i <= last; i++) {
          const m = e[i] * f
          outF[i] -= m
          if (i < last) outF[i + 1] += m
          else outB[i] += m * 0.75
          const mb = eb[i] * f * 0.7
          outB[i] -= mb
          if (i > 0) outB[i - 1] += mb
          else outF[i] += mb * 0.75
        }
        this.strandEnergy = outF
        this.strandEnergyB = outB
      }
    }
    const decay = Math.exp(-dt / 420)
    for (const e of [this.strandEnergy, this.strandEnergyB]) {
      for (let i = 0; i < e.length; i++) {
        e[i] *= decay
        if (e[i] < 0.006) e[i] = 0
      }
    }
  }

  /** @return 빛이 남아 있으면 1 */
  private drawStrands(): number {
    const e = this.strandEnergy.map((v, i) => Math.min(1, v + this.strandEnergyB[i]))
    const W = e.length
    let lit = 0
    for (const n of [0, 1] as const) {
      const data = this.strandTex[n].image.data
      const wf = this.strandWallFade[n]
      for (let i = 0; i < W; i++) {
        const k = (e[Math.max(0, i - 1)] + 2 * e[i] + e[Math.min(W - 1, i + 1)]) / 4
        if (k > 0) lit = 1
        const tint = mixColor(GLOW.secondary, GLOW.color, Math.pow(k, 0.6))
        const r = (tint >> 16) & 0xff
        const g = (tint >> 8) & 0xff
        const b = tint & 0xff
        const amp = Math.min(1, k * 0.6 * GLOW.intensity) * wf[i]
        for (let y = 0; y < PROFILE_H; y++) {
          const d = Math.abs((y + 0.5) / PROFILE_H - 0.5) * 2
          const glow = Math.exp(-d * d * 7) * (1 - d * d)
          const core = Math.exp(-d * d * 60) * k
          const o = (y * W + i) * 4
          data[o] = r + (255 - r) * core
          data[o + 1] = g + (255 - g) * core
          data[o + 2] = b + (255 - b) * core
          data[o + 3] = Math.round(255 * Math.min(1, amp * (glow * 0.8 + core * 0.6)))
        }
      }
      this.strandTex[n].flush()
    }
    return lit
  }

  /** 격자 칸마다 가장 가까운 벽까지의 거리로 wallFade 를 채운다. */
  private computeWallFade() {
    const T = this.tile
    const { nx, ny, h, solid } = this
    const R = Math.ceil((T * 0.75) / h)
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i
        if (solid[k]) continue
        let best = Infinity
        for (let dj = -R; dj <= R; dj++) {
          const jj = j + dj
          if (jj < 0 || jj >= ny) continue
          for (let di = -R; di <= R; di++) {
            const ii = i + di
            if (ii < 0 || ii >= nx || !solid[jj * nx + ii]) continue
            // 벽 칸 가장자리까지의 거리(칸 중심끼리 거리에서 반 칸을 뺀다)
            const dx = Math.max(0, Math.abs(di) - 0.5) * h
            const dy = Math.max(0, Math.abs(dj) - 0.5) * h
            best = Math.min(best, Math.hypot(dx, dy))
          }
        }
        this.wallFade[k] = smoothstep(T * 0.05, T * 0.6, best)
      }
    }
  }

  /** 경로 좌표(s, u)의 wallFade. 격자 밖이면 1. */
  private wallFadeAt(s: number, u: number): number {
    const i = Math.floor((s - this.s0) / this.h)
    const j = Math.floor((u - this.u0) / this.h)
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return 1
    return this.wallFade[j * this.nx + i]
  }

  /**
   * 곡선이 옆으로 벌어질 수 있는 폭. 옆 칸이 벽이면 좁고, 벽 근처에서는 부드럽게 좁아진다.
   */
  private strandLimits(bins: number): { pos: number[]; neg: number[] } {
    const T = this.tile
    const raw = (side: 1 | -1) => {
      const out: number[] = []
      for (let i = 0; i < bins; i++) {
        const s = i * this.step
        out.push(this.blockedAt(s, side * T) ? T * 0.3 : T * 1.2)
      }
      return out
    }
    const smooth = (arr: number[]) => {
      const w = Math.round((T * 0.45) / this.step)
      // 벽 앞에서 미리 좁아지도록 최소값으로 넓힌 뒤 평균으로 부드럽게
      const mins = arr.map((_, i) => Math.min(...arr.slice(Math.max(0, i - w), i + w + 1)))
      return mins.map((_, i) => {
        const part = mins.slice(Math.max(0, i - w), i + w + 1)
        return part.reduce((a, b) => a + b, 0) / part.length
      })
    }
    return { pos: smooth(raw(1)), neg: smooth(raw(-1)) }
  }

  /** y = side * sin x / x. x = 0 은 출발 지점이고 도착 지점 쪽으로 갈수록 x 가 커진다(처음에 크고 끝으로 갈수록 작아짐). */
  private strandOffset(s: number, side: 1 | -1, posLimit: number, negLimit: number): number {
    const T = this.tile
    const wavelength = Math.max(T * 2.6, this.length / 3.5)
    const x = (Math.max(0, s) / wavelength) * 2 * Math.PI
    const sinc = x < 1e-4 ? 1 : Math.sin(x) / x
    const u = side * T * 0.55 * sinc
    // 벽 쪽으로는 부드럽게 눌린다
    const lim = u >= 0 ? posLimit : negLimit
    return lim * Math.tanh(u / lim)
  }

  // ------------------------------------------------------------ 좌표

  private headOf(m: Mover): number {
    return Math.max(0, Math.min(this.length, ((m.x - this.from.x) * this.dir.x + (m.y - this.from.y) * this.dir.y) * this.tile))
  }

  /** 경로 좌표(s, u)가 벽 칸 안인가 */
  private blockedAt(s: number, u: number): boolean {
    const T = this.tile
    const a = Math.floor((s + T / 2) / T)
    const c = Math.floor((u + T / 2) / T)
    if (a >= 0 && a * T <= this.length && c === 0) return false // 지나온 경로는 비어 있다
    return this.isBlocked(this.from.x + this.dir.x * a + this.normal.x * c, this.from.y + this.dir.y * a + this.normal.y * c)
  }

  private toWorld(s: number, u: number): Point {
    const T = this.tile
    return {
      x: (this.from.x + 0.5) * T + this.dir.x * s + this.normal.x * u,
      y: (this.from.y + 0.5) * T + this.dir.y * s + this.normal.y * u,
    }
  }
}
