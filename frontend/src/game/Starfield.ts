import { Container, Graphics, GraphicsContext, Sprite, Texture } from 'pixi.js'
import { Palette } from './palette'
import { hash } from './parallax'

interface StarLayerSpec {
  /** 맵을 1로 둔 이동 속도. 작을수록 멀다 */
  depth: number
  /** 이미지 한 장에 넣을 별의 수 */
  stars: number
  radius: [number, number]
  alpha: [number, number]
  /** 은하수처럼 별이 몰린 곳의 수. 0 이면 고르게 흩어진다 */
  clusters: number
  /** 빛무리를 두른 밝은 별의 수 */
  bright: number
  /**
   * 별이 빽빽하면 이미지 한 장으로 굽고, 듬성듬성하면 별 자리만 작은 점 이미지로 찍는다.
   * 화면 전체를 덮는 투명 이미지를 겹칠수록 무거워지기 때문이다.
   */
  baked: boolean
}

/** 별 이미지 한 변(화면 px) */
const TILE_SIZE = 512
/** 층마다 만들어 두는 이미지 수. 반 바퀴 돌린 것까지 섞어 두 배로 쓴다. */
const VARIANTS = 2

/** 먼 층일수록 작고 어둡고 촘촘하다. 먼 것부터 그린다. */
const LAYERS: StarLayerSpec[] = [
  { depth: 0.012, stars: 6500, radius: [0.3, 0.6], alpha: [0.18, 0.65], clusters: 5, bright: 0, baked: true },
  { depth: 0.025, stars: 2700, radius: [0.35, 0.7], alpha: [0.22, 0.75], clusters: 4, bright: 0, baked: true },
  { depth: 0.045, stars: 1280, radius: [0.45, 0.8], alpha: [0.3, 0.85], clusters: 3, bright: 0, baked: false },
  { depth: 0.075, stars: 480, radius: [0.5, 0.95], alpha: [0.35, 0.95], clusters: 0, bright: 0, baked: false },
  { depth: 0.11, stars: 190, radius: [0.6, 1.1], alpha: [0.45, 1], clusters: 0, bright: 2, baked: false },
  { depth: 0.16, stars: 75, radius: [0.7, 1.3], alpha: [0.55, 1], clusters: 0, bright: 1, baked: false },
  { depth: 0.23, stars: 28, radius: [0.9, 1.7], alpha: [0.65, 1], clusters: 0, bright: 1, baked: false },
]

const NEBULA = { depth: 0.01, size: 1600, clouds: 26 }

/** 별 색: 대부분 흰 보라, 가끔 푸르거나 따뜻한 별 */
const STAR_COLORS = [Palette.star, Palette.star, 0xffffff, 0xb9d4ff, 0xffe2c4]

/** 미리 만들어 둔 무늬: 구운 이미지이거나 점 이미지들의 묶음 */
type Pattern = Texture | GraphicsContext

/** 미리 만들어 둔 무늬 몇 개를 바둑판 자리마다 무작위로 골라 이어 붙인 층 */
class TileLayer {
  readonly root = new Container()

  constructor(
    private readonly patterns: Pattern[],
    private readonly size: number,
    private readonly depth: number,
    private readonly seed: number,
  ) {}

  update(camX: number, camY: number, scale: number, width: number, height: number) {
    const { size, patterns, root } = this
    const left = width / 2 - camX * scale * this.depth
    const top = height / 2 - camY * scale * this.depth
    let used = 0
    for (let ty = Math.floor(-top / size); ty * size + top < height; ty++) {
      for (let tx = Math.floor(-left / size); tx * size + left < width; tx++) {
        const tile = root.children[used++] ?? root.addChild(patterns[0] instanceof Texture ? new Sprite() : new Graphics())
        // 같은 자리에는 늘 같은 이미지가 와야 움직여도 별이 바뀌지 않는다
        const pick = Math.floor(hash(tx, ty, this.seed) * patterns.length * 2)
        const pattern = patterns[pick % patterns.length]
        if (pattern instanceof Texture) (tile as Sprite).texture = pattern
        else (tile as Graphics).context = pattern
        tile.pivot.set(size / 2)
        // 이어지게 그린 이미지가 한 장뿐이면(성운) 돌리지 않는다
        tile.rotation = patterns.length > 1 && pick >= patterns.length ? Math.PI : 0
        tile.position.set(left + (tx + 0.5) * size, top + (ty + 0.5) * size)
        tile.visible = true
      }
    }
    for (let i = used; i < root.children.length; i++) root.children[i].visible = false
  }

  destroy() {
    for (const pattern of this.patterns) {
      if (pattern instanceof Texture) pattern.destroy(true)
      else pattern.destroy() // 점 이미지는 여러 무늬가 함께 쓰므로 Starfield 가 지운다
    }
  }
}

/** 어느 방향으로 얼마나 가도 이어지는 우주 배경 */
export class Starfield {
  readonly root = new Container()
  private readonly layers: TileLayer[]
  private readonly dot = drawDot([[0, 1], [0.35, 1], [1, 0]], 16)
  private readonly halo = drawDot([[0, 1], [0.4, 0.4], [1, 0]], 64)

  constructor(resolution: number) {
    // 성운은 흐릿해서 낮은 해상도로 충분하다
    const nebula = new TileLayer([drawTile(NEBULA.size, 0.25, drawNebula)], NEBULA.size, NEBULA.depth, 0)
    const stars = LAYERS.map((spec, i) => {
      const patterns = Array.from({ length: VARIANTS }, () => {
        const stars = makeStars(spec)
        return spec.baked ? drawTile(TILE_SIZE, resolution, (ctx) => bakeStars(ctx, stars)) : this.stampStars(stars)
      })
      const layer = new TileLayer(patterns, TILE_SIZE, spec.depth, i + 1)
      if (!spec.baked) layer.root.blendMode = 'add'
      return layer
    })
    this.layers = [nebula, ...stars]
    this.root.addChild(...this.layers.map((layer) => layer.root))
  }

  /** @param camX,camY 카메라 중심(월드 px). @param scale 맵의 화면 배율 */
  update(camX: number, camY: number, scale: number, width: number, height: number) {
    for (const layer of this.layers) layer.update(camX, camY, scale, width, height)
  }

  /** 직접 만든 텍스처는 화면을 지울 때 함께 지워지지 않는다. */
  destroy() {
    for (const layer of this.layers) layer.destroy()
    this.dot.destroy(true)
    this.halo.destroy(true)
  }

  /** 별 자리마다 점 이미지를 찍는다. 더하기로 섞으므로 진하기는 색의 밝기로 나타낸다. */
  private stampStars(stars: Star[]): GraphicsContext {
    const context = new GraphicsContext()
    for (const { x, y, radius, color, alpha, halo } of stars) {
      if (halo) context.texture(this.halo, dim(color, 0.35), x - halo, y - halo, halo * 2, halo * 2)
      const r = radius + 0.6
      context.texture(this.dot, dim(color, alpha), x - r, y - r, r * 2, r * 2)
    }
    return context
  }
}

function drawTile(size: number, resolution: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.round(size * resolution)
  const ctx = canvas.getContext('2d')!
  ctx.scale(canvas.width / size, canvas.height / size)
  draw(ctx)
  return Texture.from({ resource: canvas, resolution: canvas.width / size }, true)
}

/** 가운데가 밝은 동그란 점. 흰색이라 색을 입혀 쓴다. */
function drawDot(stops: [number, number][], size: number): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [at, alpha] of stops) gradient.addColorStop(at, rgba(0xffffff, alpha))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return Texture.from({ resource: canvas, autoGenerateMipmaps: true }, true)
}

const between = ([min, max]: [number, number], k: number) => min + (max - min) * k
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]
const rgba = (color: number, alpha: number) => `rgba(${color >> 16}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`
const dim = (color: number, k: number) =>
  (Math.round((color >> 16) * k) << 16) | (Math.round(((color >> 8) & 255) * k) << 8) | Math.round((color & 255) * k)
/** 평균 0, 표준편차 1 */
const gaussian = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2)

interface Star {
  x: number
  y: number
  radius: number
  color: number
  alpha: number
  /** 빛무리 반지름 */
  halo?: number
}

function makeStars(spec: StarLayerSpec): Star[] {
  const stars: Star[] = []
  const size = TILE_SIZE
  // 옆에 어떤 이미지가 와도 별이 잘리지 않게 끝에 걸치는 자리는 쓰지 않는다
  const inside = (v: number) => v >= spec.radius[1] && v <= size - spec.radius[1]
  const clusters = Array.from({ length: spec.clusters }, () => ({
    // 별 무리도 이미지 안에서 잦아들게 가운데 쪽에 둔다
    x: size * (0.25 + Math.random() * 0.5),
    y: size * (0.25 + Math.random() * 0.5),
    long: size * (0.1 + Math.random() * 0.08),
    wide: size * (0.03 + Math.random() * 0.05),
    // 비슷한 방향으로 길게 늘여 은하수처럼 보이게 한다
    angle: -0.6 + (Math.random() - 0.5) * 0.7,
  }))
  for (let i = 0; i < spec.stars; i++) {
    let x = Math.random() * size
    let y = Math.random() * size
    if (clusters.length && Math.random() < 0.4) {
      const c = pick(clusters)
      const a = gaussian() * c.long
      const b = gaussian() * c.wide
      x = c.x + a * Math.cos(c.angle) - b * Math.sin(c.angle)
      y = c.y + a * Math.sin(c.angle) + b * Math.cos(c.angle)
    }
    if (!inside(x) || !inside(y)) continue
    // 밝은 별은 드물게
    const k = Math.random() ** 3
    stars.push({ x, y, radius: between(spec.radius, k), color: pick(STAR_COLORS), alpha: between(spec.alpha, k) })
  }
  for (let i = 0; i < spec.bright; i++) {
    stars.push({
      x: Math.random() * size,
      y: Math.random() * size,
      radius: 1.2,
      color: pick(STAR_COLORS),
      alpha: 1,
      halo: 5 + Math.random() * 5,
    })
  }
  return stars
}

function bakeStars(ctx: CanvasRenderingContext2D, stars: Star[]) {
  for (const { x, y, radius, color, alpha } of stars) {
    ctx.fillStyle = rgba(color, alpha)
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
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
