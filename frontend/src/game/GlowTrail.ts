import { Container, Matrix, Sprite, Texture } from 'pixi.js'
import type { Point } from '../api/types'

/**
 * 이동 빛 이펙트. Vue Bits 의 Glow Cursor(ion 프리셋)처럼 움직이는 동안 빛이 쌓이고,
 * 멈추면 관성으로 앞으로 밀리며 퍼졌다가 사라진다.
 *
 * 가운데 빛은 경로 주변의 작은 2D 격자 위에서 흐른다(빛 세기 + 갓 지나간 열기).
 * - 움직이는 방향으로 흘러가다가 도착 칸 한가운데(캐릭터가 멈춘 곳)에서 멈춰 쌓인다. 튕기지 않는다.
 * - 벽에 가까울수록 빛이 서서히 옅어져, 벽에 닿기 전에 사그라든다(벽에서 끊겨 보이지 않게).
 * - 옆으로 천천히 번지기도 하지만, 경로에서 멀어질수록 빨리 사라져 너무 넓게 퍼지지 않는다.
 * - 빛은 출발 지점에서 도착 지점까지 남는다. 칼로 자른 듯한 경계는 없다.
 *
 * 꾸미기에서 사인파를 산 플레이어는(sine) 양옆으로 훨씬 얇은 같은 빛 두 줄이 y = ±0.8·(1 - x/f)·sin(f·π·e^(-0.02x)) 모양으로 따라간다(x = 0 출발, x = f 도착, 단위는 칸).
 * 끝으로 갈수록 폭이 줄어 도착 지점에서 0 이 된다. 곡선은 벽에 막히지 않고 블록 위로 지나간다.
 */

export const GLOW = {
  color: 0x7ff3ff,
  secondary: 0x3a5bff,
  intensity: 1.6,
}

/** 멈춘 뒤 양옆 곡선을 출발점부터 끝까지 지우는 데 걸리는 시간(ms) */
const STRAND_ERASE_MS = 520

interface Mover {
  x: number
  y: number
}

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
  private energy: Float32Array
  private heat: Float32Array
  private readonly field: CanvasTexture

  // ---- 양옆 얇은 곡선
  private readonly step: number
  private strandEnergy: Float32Array
  /** 멈춘 뒤 지난 시간(ms). 곡선은 출발점부터 끝까지 차례로 지워진다. */
  private strandEraseTime = 0
  /** 이 위치(s)보다 뒤의 곡선은 지워졌다 */
  private strandTail = -Infinity
  /** 곡선은 Canvas 2D 로 그린다. 급하게 꺾이는 꼭짓점도 깔끔하게 이어진다. */
  private readonly strandTex: CanvasTexture
  private readonly strandScale: number
  /** 곡선 두 줄의 점(캔버스 픽셀 좌표), 각 bin 의 시작점 */
  private readonly strandPts: [Float32Array, Float32Array]

  constructor(
    private readonly from: Point,
    to: Point,
    private readonly tile: number,
    private readonly isBlocked: (x: number, y: number) => boolean,
    private readonly sine: boolean,
    /** 빛이 관성으로 앞으로 흐르는지. 급히 느려지는 이동에서는 빛이 캐릭터를 앞지르므로 끈다 */
    private readonly inertia = true,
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
    this.heat = new Float32Array(n)
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const s = this.s0 + (i + 0.5) * this.h
        const u = this.u0 + (j + 0.5) * this.h
        const k = j * this.nx + i
        this.solid[k] = this.blockedAt(s, u) ? 1 : 0
        // 경로 옆 0.7칸, 출발 지점 뒤, 도착 지점 앞을 벗어나면 점점 빨리 사라진다
        const side = smoothstep(T * 0.7, T * 2.2, Math.abs(u))
        const back = smoothstep(-T * 0.2, -T * 1.3, s)
        const ahead = smoothstep(this.length, this.length + T * 0.5, s) * 3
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
    this.step = T / 16
    const bins = Math.ceil(this.length / this.step) + 1
    this.strandEnergy = new Float32Array(bins)
    // 곡선은 벽에 막히지 않고 블록 위로 그대로 지나간다. 가운데 빛과 같은 영역을 더 촘촘한 캔버스로 덮는다.
    this.strandScale = T / 32
    this.strandTex = new CanvasTexture(Math.ceil((this.nx * this.h) / this.strandScale), Math.ceil((this.ny * this.h) / this.strandScale))
    const toPx = (side: 1 | -1) => {
      const pts = new Float32Array((bins + 1) * 2)
      for (let i = 0; i <= bins; i++) {
        const sAt = Math.min(this.length, i * this.step)
        pts[i * 2] = (sAt - this.s0) / this.strandScale
        pts[i * 2 + 1] = (this.strandOffset(sAt, side) - this.u0) / this.strandScale
      }
      return pts
    }
    this.strandPts = [toPx(1), toPx(-1)]
    const strandSprite = new Sprite(this.strandTex.texture)
    const ss = this.strandScale
    strandSprite.setFromMatrix(new Matrix(this.dir.x * ss, this.dir.y * ss, this.normal.x * ss, this.normal.y * ss, origin.x, origin.y))
    if (sine) this.root.addChild(strandSprite)
  }

  /** 이동이 끝났음을 알린다. 이후엔 새 빛을 만들지 않고 남은 빛만 관성으로 밀리며 사라진다. */
  stop(head: Mover) {
    if (!this.moving) return
    this.deposit(this.headOf(head))
    this.moving = false
    if (this.inertia) this.flow = Math.max(this.flow, 0.9)
  }

  /** @return 계속 그려야 하면 true */
  update(now: number, head: Mover | null): boolean {
    const dt = this.lastTime === null ? 16 : Math.min(50, now - this.lastTime)
    this.lastTime = now
    if (this.moving && head) {
      const s = this.headOf(head)
      // 움직이는 속도의 일부가 빛의 관성이 된다
      if (this.inertia && dt > 0) this.flow = Math.max(this.flow * 0.8, ((s - this.lastHead) / dt) * 0.3)
      this.deposit(s)
    }

    this.stepField(dt)
    if (this.sine) this.stepStrands(dt)
    this.flow *= Math.exp(-dt / (this.moving ? 400 : 280))

    const lit = this.drawField() | (this.sine ? this.drawStrands() : 0)
    if (!this.moving && !lit) {
      this.destroy()
      return false
    }
    return true
  }

  destroy() {
    if (!this.root.destroyed) this.root.destroy({ children: true })
    this.field.destroy()
    this.strandTex.destroy()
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
    // 1) 관성: 앞으로 흐르다 도착 칸 한가운데에서 멈춘다
    const move = (this.flow * dt) / this.h
    if (move > 0.002) {
      const subs = Math.ceil(move / 0.45)
      const f = move / subs
      for (let n = 0; n < subs; n++) {
        this.energy = this.advect(this.energy, f)
        this.heat = this.advect(this.heat, f)
      }
    }
    // 2) 천천히 번짐
    this.energy = this.diffuse(this.energy, 0.1 * dt * 0.016)
    // 3) 사라짐
    const eDecay = 1 / 420
    const hDecay = 1 / 150
    for (let k = 0; k < nx * ny; k++) {
      if (solid[k]) continue
      this.energy[k] *= Math.exp(-dt * (eDecay + this.fade[k]))
      this.heat[k] *= Math.exp(-dt * (hDecay + this.fade[k]))
    }
  }

  /** 빛을 앞(+i)으로 옮긴다. 다음 칸이 도착 지점을 넘거나 벽이면 그 자리에 머문다. */
  private advect(src: Float32Array, f: number): Float32Array {
    const { nx, ny, solid } = this
    const out = src.slice()
    // 중심이 도착 지점(s = length)을 넘는 첫 칸
    const stopI = Math.floor((this.length - this.s0) / this.h + 0.5)
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i + 1 < Math.min(nx, stopI + 1); i++) {
        const k = j * nx + i
        const v = src[k]
        if (v < 1e-4 || solid[k] || solid[k + 1]) continue
        const m = v * f
        out[k] -= m
        out[k + 1] += m
      }
    }
    return out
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
      const e = this.energy[k]
      const o = k * 4
      if (e < 0.01) {
        data[o + 3] = 0
        continue
      }
      lit = 1
      const hh = Math.min(e, this.heat[k])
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
    const T = this.tile
    // 갓 지나간 곳일수록 하얗고, 시간이 지나면 파랗게 식는다
    const decay = Math.exp(-dt / 900)
    const e = this.strandEnergy
    for (let i = 0; i < e.length; i++) e[i] *= decay
    if (this.moving) return
    // 멈춘 뒤엔 출발점에서 도착점 쪽으로 차례로 지운다(중간에서 멈추지 않고 끝까지)
    this.strandEraseTime += dt
    const k = Math.min(1, this.strandEraseTime / STRAND_ERASE_MS)
    const eased = k * k * (3 - 2 * k)
    this.strandTail = -T * 0.8 + (this.length + T * 1.6) * eased
  }

  /** @return 빛이 남아 있으면 1 */
  private drawStrands(): number {
    const T = this.tile
    const e = this.strandEnergy
    const ctx = this.strandTex.ctx
    const { width, height } = this.strandTex.canvas
    ctx.clearRect(0, 0, width, height)
    // 겹치는 곳은 더하지 않고 밝은 쪽을 취해, 이음매가 구슬처럼 밝아지지 않게
    ctx.globalCompositeOperation = 'lighten'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const W = e.length
    // 넓고 옅은 빛 → 가늘고 밝은 심
    for (const [width, alphaMul, whiteMul] of [[0.12, 0.35, 0], [0.035, 1, 0.6]] as const) {
      ctx.lineWidth = (T * width) / this.strandScale
      for (const pts of this.strandPts) {
        for (let i = 0; i + 1 < W; i++) {
          const k = (e[Math.max(0, i - 1)] + 2 * e[i] + e[Math.min(W - 1, i + 1)]) / 4
          if (k <= 0.004) continue
          const sAt = i * this.step
          // 지우개(tail)가 지나간 곳은 사라지고, 바로 앞은 부드럽게 옅어진다
          // 움직이는 동안엔 tail 이 -Infinity 라 smoothstep 이 NaN 이 되므로 따로 다룬다
          const erase = this.moving ? 1 : smoothstep(this.strandTail, this.strandTail + T * 0.8, sAt)
          if (erase <= 0) continue
          // 도착 지점 앞(벽 쪽)에서는 가운데 빛처럼 미리 사그라든다
          const endFade = smoothstep(this.length + T * 0.05, this.length - T * 0.6, sAt)
          const alpha = Math.min(1, Math.max(k, 0.35) * 0.7 * GLOW.intensity) * erase * endFade * alphaMul
          if (alpha <= 0.003) continue
          const tint = mixColor(mixColor(GLOW.secondary, GLOW.color, Math.pow(k, 0.6)), 0xffffff, k * whiteMul)
          ctx.strokeStyle = `rgba(${(tint >> 16) & 0xff},${(tint >> 8) & 0xff},${tint & 0xff},${alpha})`
          ctx.beginPath()
          ctx.moveTo(pts[i * 2], pts[i * 2 + 1])
          ctx.lineTo(pts[i * 2 + 2], pts[i * 2 + 3])
          ctx.stroke()
        }
      }
    }
    this.strandTex.texture.source.update()
    // 지우개 위치로 판단하면 소수점 오차 때문에 끝나지 않는 이동이 있어, 지난 시간으로 판단한다
    return this.moving || this.strandEraseTime < STRAND_ERASE_MS ? 1 : 0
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
        // 움직이던 방향 앞쪽의 벽은 훨씬 멀리서부터 옅어지게 한다(벽에서 끊겨 보이지 않게)
        // 도착 칸 한가운데에서 둥글게 끝난다
        const s = this.s0 + (i + 0.5) * h
        const tip = smoothstep(this.length + T * 0.2, this.length - T * 0.2, s)
        this.wallFade[k] = smoothstep(T * 0.05, T * 0.6, best) * tip
      }
    }
  }

  /**
   * y = ±0.8 · (1 - x/f) · sin(f·π·e^(-0.02x)). 단위는 칸.
   * 출발 지점이 x = 0, 도착 지점이 x = f(이동한 칸 수).
   */
  private strandOffset(s: number, side: 1 | -1): number {
    const T = this.tile
    const f = Math.max(1, this.length / T)
    const x = Math.max(0, Math.min(f, s / T))
    const y = 0.8 * (1 - x / f) * Math.sin(f * Math.PI * Math.exp(-0.02 * x))
    return side * y * T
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
