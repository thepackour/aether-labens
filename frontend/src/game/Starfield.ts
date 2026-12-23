import { Container, Texture, TilingSprite } from 'pixi.js'
import { Palette } from './palette'

interface StarLayerSpec {
  /** 맵을 1로 둔 이동 속도. 작을수록 멀다 */
  depth: number
  /**
   * 반복 무늬 한 변(화면 px). 층마다 서로 다르게 해서 겹쳤을 때 반복이 눈에 띄지 않게 한다.
   */
  size: number
  stars: number
  radius: [number, number]
  alpha: [number, number]
  /** 은하수처럼 별이 몰린 곳의 수. 0 이면 고르게 흩어진다 */
  clusters: number
  /** 빛무리를 두른 밝은 별의 수 */
  bright: number
}

/** 먼 층일수록 작고 어둡고 촘촘하다. 먼 것부터 그린다. */
const LAYERS: StarLayerSpec[] = [
  { depth: 0.012, size: 900, stars: 20000, radius: [0.3, 0.6], alpha: [0.18, 0.65], clusters: 12, bright: 0 },
  { depth: 0.025, size: 760, stars: 6000, radius: [0.35, 0.7], alpha: [0.22, 0.75], clusters: 8, bright: 0 },
  { depth: 0.045, size: 640, stars: 2000, radius: [0.45, 0.8], alpha: [0.3, 0.85], clusters: 5, bright: 0 },
  { depth: 0.075, size: 700, stars: 900, radius: [0.5, 0.95], alpha: [0.35, 0.95], clusters: 0, bright: 0 },
  { depth: 0.11, size: 820, stars: 480, radius: [0.6, 1.1], alpha: [0.45, 1], clusters: 0, bright: 4 },
  { depth: 0.16, size: 960, stars: 260, radius: [0.7, 1.3], alpha: [0.55, 1], clusters: 0, bright: 5 },
  { depth: 0.23, size: 1100, stars: 130, radius: [0.9, 1.7], alpha: [0.65, 1], clusters: 0, bright: 6 },
]

const NEBULA = { depth: 0.01, size: 1600, clouds: 26 }

/** 별 색: 대부분 흰 보라, 가끔 푸르거나 따뜻한 별 */
const STAR_COLORS = [Palette.star, Palette.star, 0xffffff, 0xb9d4ff, 0xffe2c4]

/** 어느 방향으로 얼마나 가도 이어지는 우주 배경. 무늬를 한 번만 그려 두고 이어 붙인다. */
export class Starfield {
  readonly root = new Container()
  private readonly layers: { sprite: TilingSprite; depth: number }[] = []

  constructor(resolution: number) {
    // 성운은 흐릿해서 낮은 해상도로 충분하다
    this.add(drawTile(NEBULA.size, 0.25, drawNebula), NEBULA.depth)
    for (const spec of LAYERS) this.add(drawTile(spec.size, resolution, (ctx) => drawStars(ctx, spec)), spec.depth)
  }

  /** @param camX,camY 카메라 중심(월드 px). @param scale 맵의 화면 배율 */
  update(camX: number, camY: number, scale: number, width: number, height: number) {
    for (const { sprite, depth } of this.layers) {
      sprite.setSize(width, height)
      sprite.tilePosition.set(width / 2 - camX * scale * depth, height / 2 - camY * scale * depth)
    }
  }

  /** 직접 만든 텍스처는 화면을 지울 때 함께 지워지지 않는다. */
  destroy() {
    for (const { sprite } of this.layers) sprite.texture.destroy(true)
  }

  private add(texture: Texture, depth: number) {
    const sprite = new TilingSprite({ texture, width: 1, height: 1 })
    this.layers.push({ sprite, depth })
    this.root.addChild(sprite)
  }
}

function drawTile(size: number, resolution: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.round(size * resolution)
  const ctx = canvas.getContext('2d')!
  ctx.scale(canvas.width / size, canvas.height / size)
  draw(ctx)
  return Texture.from({ resource: canvas, resolution: canvas.width / size, addressMode: 'repeat' }, true)
}

const between = ([min, max]: [number, number], k: number) => min + (max - min) * k
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]
const rgba = (color: number, alpha: number) => `rgba(${color >> 16}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`
/** 평균 0, 표준편차 1 */
const gaussian = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2)

function drawStars(ctx: CanvasRenderingContext2D, spec: StarLayerSpec) {
  const { size } = spec
  const wrap = (v: number) => ((v % size) + size) % size
  const clusters = Array.from({ length: spec.clusters }, () => ({
    x: Math.random() * size,
    y: Math.random() * size,
    long: size * (0.1 + Math.random() * 0.14),
    wide: size * (0.03 + Math.random() * 0.05),
    // 비슷한 방향으로 길게 늘여 은하수처럼 이어져 보이게 한다
    angle: -0.6 + (Math.random() - 0.5) * 0.7,
  }))
  for (let i = 0; i < spec.stars; i++) {
    let x = Math.random() * size
    let y = Math.random() * size
    if (clusters.length && Math.random() < 0.55) {
      const c = pick(clusters)
      const a = gaussian() * c.long
      const b = gaussian() * c.wide
      x = wrap(c.x + a * Math.cos(c.angle) - b * Math.sin(c.angle))
      y = wrap(c.y + a * Math.sin(c.angle) + b * Math.cos(c.angle))
    }
    // 밝은 별은 드물게
    const k = Math.random() ** 3
    ctx.fillStyle = rgba(pick(STAR_COLORS), between(spec.alpha, k))
    ctx.beginPath()
    ctx.arc(x, y, between(spec.radius, k), 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < spec.bright; i++) {
    const color = pick(STAR_COLORS)
    const r = 5 + Math.random() * 5
    // 빛무리가 무늬 끝에서 잘리지 않게 안쪽에만 둔다
    const x = r + Math.random() * (size - r * 2)
    const y = r + Math.random() * (size - r * 2)
    glow(ctx, x, y, r, color, 0.35)
    ctx.fillStyle = rgba(0xffffff, 0.95)
    ctx.beginPath()
    ctx.arc(x, y, 1.2, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawNebula(ctx: CanvasRenderingContext2D) {
  const { size, clouds } = NEBULA
  for (let i = 0; i < clouds; i++) {
    const r = 180 + Math.random() * 320
    const x = Math.random() * size
    const y = Math.random() * size
    const color = Palette.nebula[i % Palette.nebula.length]
    // 끝에 걸친 구름은 반대편에도 그려야 이어 붙였을 때 끊기지 않는다
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) glow(ctx, x + dx, y + dy, r, color, 0.3)
  }
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: number, alpha: number) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
  gradient.addColorStop(0, rgba(color, alpha))
  gradient.addColorStop(0.4, rgba(color, alpha * 0.4))
  gradient.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = gradient
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}
