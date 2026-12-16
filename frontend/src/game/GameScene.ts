import { Application, Container, Graphics, Text } from 'pixi.js'
import type { PlayerInfo, Point } from '../api/types'
import { CellType, cellType, cellValue } from './cell'
import { ChunkStore, chunkKey } from './ChunkStore'
import { colorOf, Palette } from './palette'

/** 월드 좌표 1칸 = 32px. 화면 배율은 scale 로 맞춘다. */
export const TILE = 32

interface ChunkView {
  container: Container
  cracked: CrackedView[]
  colors: ColorView[]
}

interface CrackedView {
  root: Container
  red: Graphics
  cyan: Graphics
  phase: number
}

interface ColorView {
  root: Container
  glow: Graphics
  x: number
  y: number
  phase: number
}

interface PlayerView {
  root: Container
  /** 화면에 그려지는 위치(칸 단위, 애니메이션 중엔 소수) */
  x: number
  y: number
  anim?: { from: Point; to: Point; start: number; duration: number; done: () => void }
}

interface Trail {
  g: Graphics
  from: Point
  view: PlayerView
  to: Point
  fadeStart: number | null
  seed: number
}

/**
 * PixiJS 로 맵을 그린다. 상태는 ChunkStore 가 들고, 여기는 그리기만 한다.
 */
export class GameScene {
  private app = new Application()
  private stars = new Container()
  private world = new Container()
  private chunkLayer = new Container()
  private crystalLayer = new Container()
  private trailLayer = new Container()
  private playerLayer = new Container()
  private selection = new Graphics()

  private chunkViews = new Map<string, ChunkView>()
  private crystalViews = new Map<string, Graphics>()
  private playerViews = new Map<string, PlayerView>()
  private trails: Trail[] = []

  private scale = 1
  private viewRadius = 10
  private time = 0
  private selected: Point | null = null
  private myId: string | null = null
  private myCell: Point = { x: 0, y: 0 }
  private ready = false

  constructor(private readonly store: ChunkStore) {}

  async init(host: HTMLElement) {
    await this.app.init({
      resizeTo: host,
      background: Palette.background,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    })
    host.appendChild(this.app.canvas)

    this.buildBackground()
    this.app.stage.addChild(this.stars, this.world)
    this.world.addChild(this.chunkLayer, this.crystalLayer, this.trailLayer, this.playerLayer, this.selection)

    this.app.renderer.on('resize', () => this.updateScale())
    this.updateScale()
    this.app.ticker.add((ticker) => this.tick(ticker.deltaMS))
    this.ready = true
  }

  get canvas(): HTMLCanvasElement {
    return this.app.canvas
  }

  destroy() {
    if (this.ready) this.app.destroy(true, { children: true })
    this.ready = false
  }

  setViewRadius(radius: number) {
    this.viewRadius = radius
    this.updateScale()
  }

  setMe(id: string) {
    this.myId = id
  }

  // ---------------------------------------------------------------- 맵

  /** 청크 하나를 다시 그린다. 경계 칸의 네온 선은 이웃 청크에 따라 달라지므로 이웃도 같이 그린다. */
  renderChunkAndNeighbors(cx: number, cy: number) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (this.store.hasChunk(cx + dx, cy + dy)) this.renderChunk(cx + dx, cy + dy)
      }
    }
  }

  renderChunk(cx: number, cy: number) {
    this.removeChunkView(cx, cy)
    const size = this.store.chunkSize
    const container = new Container()
    const fill = new Graphics()
    const glow = new Graphics()
    const neon = new Graphics()
    const detail = new Graphics()
    glow.blendMode = 'add'
    container.addChild(fill, glow, neon, detail)
    const view: ChunkView = { container, cracked: [], colors: [] }

    const isWall = (x: number, y: number) => {
      const c = this.store.getCell(x, y)
      return c === undefined || cellType(c) === CellType.WALL
    }

    const inset = 2
    for (let ly = 0; ly < size; ly++) {
      for (let lx = 0; lx < size; lx++) {
        const x = cx * size + lx
        const y = cy * size + ly
        const cell = this.store.getCell(x, y)!
        const type = cellType(cell)
        if (type === CellType.CRACKED) {
          view.cracked.push(this.makeCracked(container, x, y, cellValue(cell)))
          continue
        }
        if (type === CellType.COLOR) {
          view.colors.push(this.makeColor(container, x, y, cellValue(cell)))
          continue
        }
        if (type !== CellType.WALL) continue

        const px = x * TILE
        const py = y * TILE
        fill.rect(px, py, TILE, TILE).fill(Palette.wallFill)

        const up = isWall(x, y - 1)
        const down = isWall(x, y + 1)
        const left = isWall(x - 1, y)
        const right = isWall(x + 1, y)
        const color = colorOf(Palette.wallNeon, cellValue(cell))

        // 이웃한 벽 칸끼리는 선을 긋지 않아 하나의 덩어리처럼 보인다
        const x0 = left ? px : px + inset
        const x1 = right ? px + TILE : px + TILE - inset
        const y0 = up ? py : py + inset
        const y1 = down ? py + TILE : py + TILE - inset
        const edges: [number, number, number, number][] = []
        if (!up) edges.push([x0, py + inset, x1, py + inset])
        if (!down) edges.push([x0, py + TILE - inset, x1, py + TILE - inset])
        if (!left) edges.push([px + inset, y0, px + inset, y1])
        if (!right) edges.push([px + TILE - inset, y0, px + TILE - inset, y1])
        for (const [ax, ay, bx, by] of edges) {
          neon.moveTo(ax, ay).lineTo(bx, by)
          glow.moveTo(ax, ay).lineTo(bx, by)
        }
        if (edges.length) {
          neon.stroke({ width: 2, color, alpha: 0.95 })
          glow.stroke({ width: 7, color, alpha: 0.18 })
        }

        // 안쪽 칸에는 테크 느낌의 회로 무늬
        if (up && down && left && right) {
          const v = cellValue(cell)
          if (v === 1) detail.circle(px + TILE / 2, py + TILE / 2, 2).fill({ color: 0x3ef0ff, alpha: 0.35 })
          if (v === 2) detail.moveTo(px + 8, py + TILE / 2).lineTo(px + TILE - 8, py + TILE / 2).stroke({ width: 1, color: 0x7a5cff, alpha: 0.4 })
        }
      }
    }

    this.chunkLayer.addChild(container)
    this.chunkViews.set(chunkKey(cx, cy), view)
    this.refreshColorRange()
  }

  removeChunkView(cx: number, cy: number) {
    const key = chunkKey(cx, cy)
    const view = this.chunkViews.get(key)
    if (!view) return
    view.container.destroy({ children: true })
    this.chunkViews.delete(key)
  }

  /** 칸 하나가 바뀌었을 때. */
  cellChanged(x: number, y: number) {
    const [cx, cy] = this.store.chunkOf(x, y)
    const size = this.store.chunkSize
    this.renderChunk(cx, cy)
    const lx = x - cx * size
    const ly = y - cy * size
    if (lx === 0 && this.store.hasChunk(cx - 1, cy)) this.renderChunk(cx - 1, cy)
    if (lx === size - 1 && this.store.hasChunk(cx + 1, cy)) this.renderChunk(cx + 1, cy)
    if (ly === 0 && this.store.hasChunk(cx, cy - 1)) this.renderChunk(cx, cy - 1)
    if (ly === size - 1 && this.store.hasChunk(cx, cy + 1)) this.renderChunk(cx, cy + 1)
  }

  private makeCracked(parent: Container, x: number, y: number, durability: number): CrackedView {
    const root = new Container()
    root.position.set(x * TILE, y * TILE)
    const core = new Graphics()
      .rect(3, 3, TILE - 6, TILE - 6)
      .fill(Palette.crackedCore)
      .moveTo(6, 9).lineTo(13, 15).lineTo(10, 21).lineTo(17, 27)
      .moveTo(13, 15).lineTo(24, 11)
      .stroke({ width: 1, color: 0xffffff, alpha: 0.35 })
    const red = new Graphics().rect(3, 3, TILE - 6, TILE - 6).stroke({ width: 2, color: Palette.glitchRed })
    const cyan = new Graphics().rect(3, 3, TILE - 6, TILE - 6).stroke({ width: 2, color: Palette.glitchCyan })
    red.blendMode = 'add'
    cyan.blendMode = 'add'
    const label = new Text({
      text: String(durability),
      style: { fill: 0xffffff, fontSize: 15, fontFamily: 'ui-monospace, monospace', fontWeight: '700' },
    })
    label.anchor.set(0.5)
    label.position.set(TILE / 2, TILE / 2)
    root.addChild(core, red, cyan, label)
    parent.addChild(root)
    return { root, red, cyan, phase: Math.random() * 1000 }
  }

  private makeColor(parent: Container, x: number, y: number, colorIndex: number): ColorView {
    const color = colorOf(Palette.blocks, colorIndex)
    const root = new Container()
    root.position.set(x * TILE, y * TILE)
    const glow = new Graphics().roundRect(-3, -3, TILE + 6, TILE + 6, 9).fill({ color, alpha: 0.35 })
    glow.blendMode = 'add'
    const body = new Graphics()
      .roundRect(3, 3, TILE - 6, TILE - 6, 6)
      .fill({ color, alpha: 0.85 })
      .roundRect(6, 6, TILE - 12, TILE - 12, 4)
      .stroke({ width: 1.5, color: 0xffffff, alpha: 0.55 })
    // 사방 화살표: 밀 수 있는 블록이라는 표시
    const arrows = new Graphics()
    const c = TILE / 2
    arrows
      .poly([c - 3, 9, c + 3, 9, c, 6]).poly([c - 3, TILE - 9, c + 3, TILE - 9, c, TILE - 6])
      .poly([9, c - 3, 9, c + 3, 6, c]).poly([TILE - 9, c - 3, TILE - 9, c + 3, TILE - 6, c])
      .fill({ color: 0xffffff, alpha: 0.9 })
    root.addChild(glow, body, arrows)
    parent.addChild(root)
    return { root, glow, x, y, phase: Math.random() * Math.PI * 2 }
  }

  /** 카메라 범위 밖의 색상 블록은 흐리게: 그 블록은 지금 움직일 수 없다. */
  private refreshColorRange() {
    const r = this.viewRadius
    for (const view of this.chunkViews.values()) {
      for (const c of view.colors) {
        const inRange = Math.abs(c.x - this.myCell.x) <= r && Math.abs(c.y - this.myCell.y) <= r
        c.root.alpha = inRange ? 1 : 0.3
      }
    }
  }

  // ---------------------------------------------------------------- 재화

  syncCrystals() {
    for (const [key, g] of this.crystalViews) {
      if (!this.store.crystals.has(key)) {
        g.destroy()
        this.crystalViews.delete(key)
      }
    }
    for (const key of this.store.crystals) {
      if (this.crystalViews.has(key)) continue
      const [x, y] = key.split(',').map(Number)
      const g = new Graphics()
        .circle(0, 0, 9).fill({ color: Palette.crystal, alpha: 0.18 })
        .poly([0, -7, 5, 0, 0, 7, -5, 0]).fill({ color: Palette.crystal, alpha: 0.95 })
        .poly([0, -7, 5, 0, 0, 0]).fill({ color: 0xffffff, alpha: 0.6 })
      g.position.set(x * TILE + TILE / 2, y * TILE + TILE / 2)
      this.crystalLayer.addChild(g)
      this.crystalViews.set(key, g)
    }
  }

  // ---------------------------------------------------------------- 플레이어

  syncPlayers() {
    for (const [id, view] of this.playerViews) {
      if (!this.store.players.has(id)) {
        view.root.destroy({ children: true })
        this.playerViews.delete(id)
      }
    }
    for (const player of this.store.players.values()) {
      const view = this.playerViews.get(player.id)
      if (!view) {
        this.playerViews.set(player.id, this.makePlayer(player))
      } else if (!view.anim) {
        view.x = player.x
        view.y = player.y
      }
      if (player.id === this.myId) {
        this.myCell = { x: player.x, y: player.y }
        this.refreshColorRange()
      }
    }
  }

  private makePlayer(player: PlayerInfo): PlayerView {
    const color = colorOf(Palette.players, player.colorIndex)
    const isMe = player.id === this.myId
    const root = new Container()
    const glow = new Graphics().circle(0, 0, 15).fill({ color, alpha: 0.3 })
    glow.blendMode = 'add'
    const body = new Graphics().circle(0, 0, 10).fill(color).circle(0, 0, 4).fill(0xffffff)
    root.addChild(glow, body)
    if (isMe) root.addChild(new Graphics().circle(0, 0, 13).stroke({ width: 2, color: 0xffffff, alpha: 0.9 }))
    const label = new Text({
      text: player.name,
      style: { fill: isMe ? 0xffffff : 0xcfc6ff, fontSize: 11, fontFamily: 'system-ui, sans-serif', fontWeight: '600' },
    })
    label.anchor.set(0.5, 1)
    label.position.set(0, -16)
    root.addChild(label)
    this.playerLayer.addChild(root)
    const view: PlayerView = { root, x: player.x, y: player.y }
    this.placePlayer(view)
    return view
  }

  /**
   * 서버가 계산한 결과대로 미끄러지는 연출. 지나간 자리에는 흰색 번개 트레일이 남는다.
   */
  animateMove(id: string, from: Point, to: Point, done: () => void = () => {}) {
    const view = this.playerViews.get(id)
    if (!view) {
      done()
      return
    }
    view.anim?.done()
    const cells = Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
    if (cells === 0) {
      view.anim = undefined
      done()
      return
    }
    view.x = from.x
    view.y = from.y
    view.anim = { from, to, start: this.time, duration: Math.min(70 + cells * 16, 260), done }
    const g = new Graphics()
    g.blendMode = 'add'
    this.trailLayer.addChild(g)
    this.trails.push({ g, from, to, view, fadeStart: null, seed: Math.random() * 1000 })
  }

  // ---------------------------------------------------------------- 선택·좌표

  setSelection(p: Point | null) {
    this.selected = p
  }

  screenToCell(sx: number, sy: number): Point {
    return {
      x: Math.floor((sx - this.world.x) / this.scale / TILE),
      y: Math.floor((sy - this.world.y) / this.scale / TILE),
    }
  }

  // ---------------------------------------------------------------- 내부

  private updateScale() {
    if (!this.app.renderer) return
    const { width, height } = this.app.screen
    this.scale = Math.min(width, height) / ((this.viewRadius * 2 + 1) * TILE)
    this.world.scale.set(this.scale)
  }

  private placePlayer(view: PlayerView) {
    view.root.position.set(view.x * TILE + TILE / 2, view.y * TILE + TILE / 2)
  }

  private tick(deltaMS: number) {
    this.time += deltaMS
    const t = this.time

    // 이동 애니메이션
    for (const view of this.playerViews.values()) {
      const anim = view.anim
      if (anim) {
        const k = Math.min(1, (t - anim.start) / anim.duration)
        const e = 1 - Math.pow(1 - k, 3)
        view.x = anim.from.x + (anim.to.x - anim.from.x) * e
        view.y = anim.from.y + (anim.to.y - anim.from.y) * e
        if (k >= 1) {
          view.anim = undefined
          anim.done()
        }
      }
      this.placePlayer(view)
    }

    // 번개 트레일
    this.trails = this.trails.filter((trail) => this.drawTrail(trail, t))

    // 카메라는 내 캐릭터에 고정
    const me = this.myId ? this.playerViews.get(this.myId) : undefined
    if (me) {
      const { width, height } = this.app.screen
      const camX = (me.x + 0.5) * TILE
      const camY = (me.y + 0.5) * TILE
      this.world.position.set(width / 2 - camX * this.scale, height / 2 - camY * this.scale)
      this.stars.position.set(-camX * this.scale * 0.15, -camY * this.scale * 0.15)
    }

    // 글리치 / 맥박
    for (const view of this.chunkViews.values()) {
      for (const c of view.cracked) {
        const n = Math.sin((t + c.phase) * 0.013) * Math.sin((t + c.phase) * 0.0071)
        const glitching = n > 0.55
        const amount = glitching ? 2 + Math.random() * 3 : 0.8
        c.red.x = -amount
        c.cyan.x = amount
        c.red.y = glitching ? (Math.random() - 0.5) * 3 : 0
        c.root.alpha = glitching && Math.random() < 0.15 ? 0.6 : 1
      }
      for (const c of view.colors) {
        c.glow.alpha = 0.55 + 0.45 * Math.sin(t * 0.004 + c.phase)
      }
    }
    for (const g of this.crystalViews.values()) {
      g.rotation = Math.sin(t * 0.002 + g.x) * 0.35
      g.scale.set(0.9 + 0.1 * Math.sin(t * 0.005 + g.y))
    }

    // 선택한 색상 블록 테두리
    this.selection.clear()
    if (this.selected) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.01)
      this.selection
        .rect(this.selected.x * TILE - 1, this.selected.y * TILE - 1, TILE + 2, TILE + 2)
        .stroke({ width: 2.5, color: 0xffffff, alpha: 0.5 + 0.5 * pulse })
    }
  }

  /** @return 계속 그려야 하면 true */
  private drawTrail(trail: Trail, t: number): boolean {
    const FADE = 380
    if (!trail.view.anim && trail.fadeStart === null) trail.fadeStart = t
    const fade = trail.fadeStart === null ? 1 : 1 - (t - trail.fadeStart) / FADE
    if (fade <= 0 || trail.view.root.destroyed) {
      trail.g.destroy()
      return false
    }
    const head = trail.fadeStart === null ? { x: trail.view.x, y: trail.view.y } : trail.to
    const ax = (trail.from.x + 0.5) * TILE
    const ay = (trail.from.y + 0.5) * TILE
    const bx = (head.x + 0.5) * TILE
    const by = (head.y + 0.5) * TILE
    const len = Math.hypot(bx - ax, by - ay)
    const segments = Math.max(2, Math.round(len / (TILE * 0.6)))
    const nx = len === 0 ? 0 : -(by - ay) / len
    const ny = len === 0 ? 0 : (bx - ax) / len

    const points: number[] = [ax, ay]
    for (let i = 1; i < segments; i++) {
      const k = i / segments
      // 번개처럼 지그재그. 매 프레임 조금씩 떨린다.
      const jitter = Math.sin(trail.seed + i * 12.9898 + Math.floor(t / 40) * 3.1) * TILE * 0.22
      points.push(ax + (bx - ax) * k + nx * jitter, ay + (by - ay) * k + ny * jitter)
    }
    points.push(bx, by)

    const g = trail.g
    g.clear()
    for (const [width, alpha] of [[12, 0.12], [6, 0.3], [2.5, 1]] as const) {
      g.moveTo(points[0], points[1])
      for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1])
      g.stroke({ width, color: Palette.trail, alpha: alpha * fade, cap: 'round', join: 'round' })
    }
    return true
  }

  private buildBackground() {
    const g = new Graphics()
    // 성운
    for (let i = 0; i < 14; i++) {
      const color = Palette.nebula[i % Palette.nebula.length]
      g.circle(Math.random() * 4000 - 500, Math.random() * 4000 - 500, 200 + Math.random() * 380).fill({ color, alpha: 0.07 })
    }
    // 별
    for (let i = 0; i < 900; i++) {
      const r = Math.random() < 0.08 ? 1.6 : 0.8
      g.circle(Math.random() * 4000 - 500, Math.random() * 4000 - 500, r).fill({ color: Palette.star, alpha: 0.2 + Math.random() * 0.6 })
    }
    this.stars.addChild(g)
  }
}
