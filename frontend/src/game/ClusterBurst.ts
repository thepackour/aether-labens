import { Container, Graphics } from 'pixi.js'
import type { ClusterArt } from './ClusterArt'
import { RINGS, SHARDS } from './clusterShape'
import { Palette } from './palette'

const LIFE_MS = 1000
/** 블록이 윤곽에 맞물려 빛나는 시간. 그다음 깨진다. */
const LOCK_MS = 130
/** 한꺼번에 그릴 에테르 결정의 최대 수 */
const MAX_CRYSTALS = 24

interface Piece {
  view: Graphics
  angle: number
  distance: number
  spin: number
}

/** 클러스터가 색 칸에 맞물렸다가 깨지며 에테르 결정이 쏟아지는 연출 */
export class ClusterBurst {
  readonly root = new Container()
  private whole: Graphics
  private rings: Graphics[]
  private shards: Piece[]
  private crystals: Piece[]

  constructor(art: ClusterArt, color: number, crystals: number, private readonly start: number) {
    this.rings = RINGS.map((_, i) => new Graphics(art.ring(i, color)))
    this.whole = new Graphics(art.cluster(color))
    this.shards = SHARDS.map(([tilt], i) => ({
      view: new Graphics(art.shard(i, color)),
      angle: tilt - Math.PI / 2,
      distance: 26 + Math.random() * 16,
      spin: (Math.random() - 0.5) * 3,
    }))
    const count = Math.min(crystals, MAX_CRYSTALS)
    this.crystals = Array.from({ length: count }, (_, i) => ({
      view: new Graphics()
        .poly([0, -5, 3.6, 0, 0, 5, -3.6, 0]).fill(Palette.crystal)
        .poly([0, -5, 3.6, 0, 0, 0]).fill({ color: 0xffffff, alpha: 0.6 }),
      angle: ((i + Math.random() * 0.8) / count) * Math.PI * 2,
      distance: 24 + Math.random() * 42,
      spin: (Math.random() - 0.5) * 5,
    }))
    this.root.addChild(...this.rings, this.whole, ...this.shards.map((s) => s.view), ...this.crystals.map((c) => c.view))
  }

  /** @return 끝났으면 false */
  update(t: number): boolean {
    const age = t - this.start
    if (age >= LIFE_MS) return false

    const locked = age < LOCK_MS
    this.whole.visible = locked
    const k = locked ? 0 : (age - LOCK_MS) / (LIFE_MS - LOCK_MS)
    const out = 1 - Math.pow(1 - k, 3)
    // 울림이 안쪽부터 바깥으로 퍼져 나간다
    this.rings.forEach((ring, i) => {
      ring.scale.set(1 + out * (1.5 + i * 0.4))
      ring.alpha = Math.max(0, 1 - k * 1.6)
    })
    for (const piece of [...this.shards, ...this.crystals]) {
      piece.view.visible = !locked
      piece.view.position.set(Math.cos(piece.angle) * piece.distance * out, Math.sin(piece.angle) * piece.distance * out)
      piece.view.rotation = piece.spin * out
    }
    for (const { view } of this.shards) {
      view.scale.set(1 - 0.5 * k)
      view.alpha = Math.max(0, 1 - k * 1.5)
    }
    for (const { view } of this.crystals) view.alpha = Math.min(1, (1 - k) * 2.5)
    return true
  }
}
