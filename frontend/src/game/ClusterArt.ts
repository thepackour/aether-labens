import { GraphicsContext } from 'pixi.js'
import { OUTLINE, RINGS, rotate, SHARDS, shardPoints } from './clusterShape'
import { Palette } from './palette'

const mix = (from: number, to: number, k: number) => {
  let out = 0
  for (const shift of [16, 8, 0]) {
    const [a, b] = [(from >> shift) & 0xff, (to >> shift) & 0xff]
    out |= Math.round(a + (b - a) * k) << shift
  }
  return out
}
const lighter = (color: number, k: number) => mix(color, 0xffffff, k)
const darker = (color: number, k: number) => mix(color, Palette.background, k)

/** 빛은 왼쪽 위에서 온다 */
const LIGHT = -0.8

/**
 * 에테르 클러스터와 색 칸의 그림. 원점은 칸의 가운데다.
 * 맵에 수백 개가 있어서 색마다 한 번만 만들어 함께 쓴다.
 */
export class ClusterArt {
  private made = new Map<string, GraphicsContext>()

  destroy() {
    for (const context of this.made.values()) context.destroy()
    this.made.clear()
  }

  /** 사방으로 자란 결정 덩어리 */
  cluster(color: number): GraphicsContext {
    return this.once(`cluster ${color}`, (g) => {
      SHARDS.forEach((_, i) => drawShard(g, i, color))
      g.circle(0, 0, 2.2).fill({ color: 0xffffff, alpha: 0.55 })
    })
  }

  /** 클러스터에서 떨어져 나온 결정 하나 */
  shard(index: number, color: number): GraphicsContext {
    return this.once(`shard ${index} ${color}`, (g) => drawShard(g, index, color))
  }

  /** 클러스터를 감싸는 은은한 빛 */
  halo(color: number): GraphicsContext {
    return this.once(`halo ${color}`, (g) => {
      for (let i = 1; i <= 8; i++) g.circle(0, 0, (23 * i) / 8).fill({ color, alpha: 0.05 })
    })
  }

  /** 색 칸의 윤곽선 하나. 속은 비어 있다. */
  ring(index: number, color: number): GraphicsContext {
    return this.once(`ring ${index} ${color}`, (g) => {
      const { size, width } = RINGS[index]
      const points = OUTLINE.flatMap(([x, y]) => [x * size, y * size])
      for (const [extra, alpha] of [[4.5, 0.09], [2.2, 0.16]]) {
        g.poly(points).stroke({ width: width + extra * (0.4 + 0.6 * size), color, alpha, join: 'round' })
      }
      g.poly(points).stroke({ width, color: lighter(color, 0.25), join: 'round' })
    })
  }

  private once(key: string, draw: (g: GraphicsContext) => void): GraphicsContext {
    let context = this.made.get(key)
    if (!context) {
      context = new GraphicsContext()
      draw(context)
      this.made.set(key, context)
    }
    return context
  }
}

function drawShard(g: GraphicsContext, index: number, color: number) {
  const [tilt, length, half] = SHARDS[index]
  const points = shardPoints(length, half).map((p) => rotate(p, tilt))
  const [root, leftLow, left, tip, right, rightLow] = points
  const ridge = rotate([half * 0.15, -length + half * 1.5], tilt)
  // 면이 빛을 향할수록 밝다
  const lit = (side: number) => 0.5 + 0.5 * Math.cos(tilt + side - LIGHT)
  const shade = (k: number) => (k > 0.5 ? lighter(color, (k - 0.5) * 1.1) : darker(color, (0.5 - k) * 1.1))
  g.poly([root, leftLow, left, ridge].flat()).fill(shade(lit(-1.2)))
  g.poly([root, ridge, right, rightLow].flat()).fill(shade(lit(1.2) * 0.8))
  g.poly([left, tip, ridge].flat()).fill(lighter(color, 0.35 + 0.45 * lit(-0.5)))
  g.poly([tip, right, ridge].flat()).fill(shade(0.35 + 0.4 * lit(0.5)))
  g.poly(points.flat()).stroke({ width: 0.7, color: lighter(color, 0.75), alpha: 0.85, join: 'round' })
}
