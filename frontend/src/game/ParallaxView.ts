import { BlurFilter, Container, Graphics, Rectangle, Sprite, type Renderer, type Texture } from 'pixi.js'
import { blocksIn, frontVisibility, PARALLAX_SHAPES, shapeSize, type ParallaxLayerSpec } from './parallax'

interface LayerStyle extends ParallaxLayerSpec {
  fill: number
  line: number
  alpha: number
  /** 흐림 세기(월드 px). 0 이면 또렷하다 */
  blur: number
}

/** 맵 뒤: 멀수록 작고 어둡다. 먼 것부터 그린다. */
const BACK: LayerStyle[] = [
  { depth: 0.16, spacing: 7, density: 0.55, seed: 11, fill: 0x090414, line: 0x1d1339, alpha: 1, blur: 0 },
  { depth: 0.25, spacing: 7, density: 0.5, seed: 23, fill: 0x0a0417, line: 0x251945, alpha: 1, blur: 0 },
  { depth: 0.36, spacing: 7, density: 0.45, seed: 41, fill: 0x0b051a, line: 0x2d1f54, alpha: 1, blur: 0 },
  { depth: 0.5, spacing: 7, density: 0.42, seed: 59, fill: 0x0c061c, line: 0x372664, alpha: 1, blur: 0 },
  { depth: 0.68, spacing: 7, density: 0.36, seed: 71, fill: 0x0d061d, line: 0x432f7a, alpha: 1, blur: 0 },
]

/** 맵 앞: 가까울수록 크고 흐리다. */
const FRONT: LayerStyle[] = [
  { depth: 1.35, spacing: 7, density: 0.4, seed: 37, fill: 0x2a1a58, line: 0xb7a4ff, alpha: 0.34, blur: 2.5 },
  { depth: 1.75, spacing: 7, density: 0.45, seed: 53, fill: 0x2a1a58, line: 0xb7a4ff, alpha: 0.34, blur: 3 },
  { depth: 2.3, spacing: 7, density: 0.5, seed: 83, fill: 0x2a1a58, line: 0xb7a4ff, alpha: 0.32, blur: 3.5 },
  { depth: 3.1, spacing: 7, density: 0.5, seed: 97, fill: 0x2a1a58, line: 0xb7a4ff, alpha: 0.28, blur: 4 },
]

interface Layer {
  style: LayerStyle
  root: Container
  textures: Texture[]
  sprites: Map<string, Sprite>
}

/** 맵 앞뒤의 장식 블록을 그린다. 충돌·선택과는 아무 관련이 없다. */
export class ParallaxView {
  /** 맵보다 먼저 그릴 것 */
  readonly back = new Container()
  /** 맵보다 나중에 그릴 것 */
  readonly front = new Container()
  private readonly layers: Layer[]

  constructor(renderer: Renderer, private readonly tile: number) {
    this.layers = [...BACK, ...FRONT].map((style) => {
      const root = new Container()
      ;(style.depth < 1 ? this.back : this.front).addChild(root)
      const textures = PARALLAX_SHAPES.map((_, i) => makeTexture(renderer, i, style, tile))
      return { style, root, textures, sprites: new Map() }
    })
  }

  /** @param camX,camY 카메라 중심(월드 px). @param scale 맵의 화면 배율 */
  update(camX: number, camY: number, scale: number, width: number, height: number) {
    for (const layer of this.layers) {
      const { root, sprites, style, textures } = layer
      const zoom = scale * style.depth
      root.scale.set(zoom)
      root.position.set(width / 2 - camX * zoom, height / 2 - camY * zoom)

      const pad = padding(style)
      const halfW = width / 2 / zoom + pad
      const halfH = height / 2 / zoom + pad
      const visible = blocksIn(style, {
        x0: (camX - halfW) / this.tile,
        y0: (camY - halfH) / this.tile,
        x1: (camX + halfW) / this.tile,
        y1: (camY + halfH) / this.tile,
      })

      const gone = new Set(sprites.keys())
      for (const block of visible) {
        gone.delete(block.key)
        const x = block.x * this.tile
        const y = block.y * this.tile
        let sprite = sprites.get(block.key)
        if (!sprite) {
          sprite = new Sprite(textures[block.shape])
          sprite.position.set(x - pad, y - pad)
          sprite.alpha = style.alpha
          root.addChild(sprite)
          sprites.set(block.key, sprite)
        }
        if (style.depth > 1) {
          const { w, h } = shapeSize(block.shape)
          const dx = Math.max(x - camX, camX - (x + w * this.tile), 0)
          const dy = Math.max(y - camY, camY - (y + h * this.tile), 0)
          sprite.alpha = style.alpha * frontVisibility((Math.hypot(dx, dy) * zoom) / (Math.min(width, height) / 2))
        }
      }
      for (const key of gone) {
        sprites.get(key)!.destroy()
        sprites.delete(key)
      }
    }
  }

  /** 스프라이트는 화면과 함께 지워지지만, 직접 구운 텍스처는 따로 지워야 한다. */
  destroy() {
    for (const layer of this.layers) for (const texture of layer.textures) texture.destroy(true)
  }
}

/** 흐림이 번질 자리(월드 px) */
const padding = (style: LayerStyle) => 2 + style.blur * 3

/** 매 프레임 흐림 필터를 돌리지 않도록 모양마다 한 번만 구워 둔다. */
function makeTexture(renderer: Renderer, shape: number, style: LayerStyle, tile: number): Texture {
  const cells = PARALLAX_SHAPES[shape]
  const has = (x: number, y: number) => cells.some((c) => c[0] === x && c[1] === y)
  const g = new Graphics()
  for (const [x, y] of cells) g.rect(x * tile, y * tile, tile, tile)
  g.fill(style.fill)
  for (const [x, y] of cells) {
    const [l, t, r, b] = [x * tile, y * tile, (x + 1) * tile, (y + 1) * tile]
    if (!has(x, y - 1)) g.moveTo(l, t).lineTo(r, t)
    if (!has(x, y + 1)) g.moveTo(l, b).lineTo(r, b)
    if (!has(x - 1, y)) g.moveTo(l, t).lineTo(l, b)
    if (!has(x + 1, y)) g.moveTo(r, t).lineTo(r, b)
  }
  g.stroke({ width: style.blur ? 5 : 2, color: style.line, cap: 'square' })
  if (style.blur) g.filters = [new BlurFilter({ strength: style.blur, quality: 4 })]

  const target = new Container()
  target.addChild(g)
  const { w, h } = shapeSize(shape)
  const pad = padding(style)
  const texture = renderer.generateTexture({
    target,
    frame: new Rectangle(-pad, -pad, w * tile + pad * 2, h * tile + pad * 2),
    // 화면에 그려질 크기에 맞춘다. 흐린 것은 해상도가 낮아도 티가 나지 않는다
    resolution: style.blur ? 1 : Math.max(0.5, style.depth * 2),
    antialias: true,
  })
  target.destroy({ children: true })
  return texture
}
