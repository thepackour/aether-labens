import { Application, Container, Graphics, Rectangle, Text } from 'pixi.js'
import { AtomView } from './AtomView'
import { FlareView } from './FlareView'
import { GlowTrail } from './GlowTrail'
import { ParallaxView } from './ParallaxView'
import { Starfield } from './Starfield'
import { blockStops } from './slide'
import { WallTint } from './wallTint'
import { XRayJumpView } from './XRayJumpView'
import type { PlayerInfo, Point } from '../api/types'
import { CellType, cellType, cellValue, isSolid, withoutBlock } from './cell'
import { onScreen, viewHalf } from './screenView'
import { ChunkStore, chunkKey } from './ChunkStore'
import { colorOf, Palette } from './palette'
import type { ZoneEvent } from './zoneEvent'
import { ZoneView } from './ZoneView'

/** 월드 좌표 1칸 = 32px. 화면 배율은 scale 로 맞춘다. */
export const TILE = 32

export interface CameraFrame {
  /** 맵 원점의 화면 위치와 한 칸의 화면 크기 */
  x: number
  y: number
  cell: number
  width: number
  height: number
  /** 화면 가운데의 칸(소수) */
  center: Point
}

/** 별과 맵 사이에 끼우는 배경 */
export interface Backdrop {
  readonly root: Container
  update(time: number, camera: CameraFrame): void
}

interface ChunkView {
  container: Container
  /** 벽 네온 선. 무지개 그라데이션 필터를 한꺼번에 받으려고 따로 둔다. */
  lines: Container
  cracked: CrackedView[]
  colors: ColorView[]
  goals: GoalView[]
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

interface GoalView {
  glow: Graphics
  phase: number
}

/** 색상 블록이 색 칸에 들어갔을 때 퍼지는 빛 */
interface GoalBurst {
  g: Graphics
  start: number
}

const BURST_MS = 520
const ZOOM_MS = 900
/** 열화상을 다시 계산하는 간격 */
const THERMAL_REFRESH_MS = 120
/** 이만큼 화면을 그리지 못했으면(다른 탭을 보는 중 등) 그 사이의 일은 연출 없이 결과만 반영한다 */
const STALLED_MS = 500
/** 같은 플레이어의 이동이 이보다 촘촘히 오면 밀린 이벤트다. 가장 짧은 이동 연출(86ms)보다 짧게 둔다. */
const BACKLOG_MS = 60

/** 이동한 시간 비율(0~1)을 이동한 거리 비율(0~1)로 바꾼다 */
type Ease = (k: number) => number

const easeOut: Ease = (k) => 1 - Math.pow(1 - k, 3)

interface PlayerView {
  root: Container
  atom: AtomView
  label: Text
  /** 화면에 그려지는 위치(칸 단위, 애니메이션 중엔 소수) */
  x: number
  y: number
  anim?: { from: Point; to: Point; start: number; duration: number; ease: Ease; done: () => void }
  /** X선 순간이동 연출. x, y 는 이미 도착한 칸이다. */
  jump?: XRayJumpView
}

interface Trail {
  glow: GlowTrail
  view: PlayerView
  /** 이 트레일을 만든 이동. view.anim 이 이것이 아니게 되면 이동이 끝난 것. */
  anim: PlayerView['anim']
}

/** 그래픽 코드를 내려받고 WebGL 화면을 연다. 맵 없이도 할 수 있어 따로 먼저 시작할 수 있다. */
export async function openApp(host: HTMLElement): Promise<Application> {
  const app = new Application()
  await app.init({
    resizeTo: host,
    background: Palette.background,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: 'webgl',
  })
  return app
}

/**
 * PixiJS 로 맵을 그린다. 상태는 ChunkStore 가 들고, 여기는 그리기만 한다.
 */
export class GameScene {
  private app = new Application()
  private stars!: Starfield
  /** 맵 앞뒤의 장식 블록 */
  private parallax!: ParallaxView
  private backdrop: Backdrop | null = null
  private world = new Container()
  private chunkLayer = new Container()
  private wallLineLayer = new Container()
  private wallTint = new WallTint()
  /** 필터를 적용할 영역. 월드 좌표라서 카메라를 따라 매 프레임 옮긴다. */
  private wallFilterArea = new Rectangle()
  private crystalLayer = new Container()
  private zoneLayer = new Container()
  private zone: ZoneView | null = null
  /** 이벤트 결정을 내가 주울 수 있는지. 아니면 흐리게 그린다. */
  private canCollectEvent = false
  private trailLayer = new Container()
  private playerLayer = new Container()
  private selection = new Graphics()
  private thermalLayer = new Graphics()
  private flareLayer = new Container()
  private flares = new Map<string, FlareView>()
  private aimArea = new Graphics()
  private aiming = false
  private thermalUntil = 0
  private thermalDrawnAt = 0
  private zoom: { from: number; to: number; start: number } | null = null

  private chunkViews = new Map<string, ChunkView>()
  private crystalViews = new Map<string, Graphics>()
  private playerViews = new Map<string, PlayerView>()
  private trails: Trail[] = []
  private bursts: GoalBurst[] = []

  private scale = 1
  private viewRadius = 10
  private time = 0
  /** 마지막으로 화면을 그린 때(performance.now 기준) */
  private drawnAt = 0
  private selected: Point | null = null
  private myId: string | null = null
  private myCell: Point = { x: 0, y: 0 }
  private ready = false
  /** 구경할 때의 카메라. 게임 중에는 null 이고 내 캐릭터에 고정된다. */
  private camera: ((deltaMS: number) => Point) | null = null
  /** 구경할 때 카메라가 비추는 칸이 놓일 화면 위치(0~1) */
  private focus: Point = { x: 0.5, y: 0.5 }

  constructor(private readonly store: ChunkStore) {}

  /** opening: 맵 정보를 기다리는 동안 미리 열어 둔 화면(openApp). 없으면 지금 연다. */
  async init(host: HTMLElement, opening = openApp(host)) {
    this.app = await opening
    host.appendChild(this.app.canvas)

    this.stars = new Starfield(this.app.renderer.resolution)
    this.parallax = new ParallaxView(this.app.renderer, TILE)
    this.app.stage.addChild(this.stars.root, this.parallax.back, this.world, this.parallax.front)
    this.thermalLayer.blendMode = 'add'
    this.world.addChild(
      this.zoneLayer, this.chunkLayer, this.wallLineLayer, this.thermalLayer, this.crystalLayer, this.trailLayer,
      this.playerLayer, this.flareLayer, this.selection, this.aimArea,
    )

    this.app.renderer.on('resize', () => {
      this.updateScale()
      this.refreshColorRange()
    })
    this.wallLineLayer.filters = [this.wallTint.filter]
    this.wallLineLayer.filterArea = this.wallFilterArea
    this.updateScale()
    this.app.ticker.add((ticker) => this.tick(ticker.deltaMS))
    this.ready = true
  }

  get canvas(): HTMLCanvasElement {
    return this.app.canvas
  }

  destroy() {
    if (this.ready) {
      this.app.destroy(true, { children: true })
      // 화면이 쓰던 텍스처라 화면을 먼저 지운 다음에 지운다
      this.stars.destroy()
      this.parallax.destroy()
    }
    this.ready = false
  }

  setViewRadius(radius: number) {
    this.viewRadius = radius
    this.updateScale()
  }

  /** 카메라 반경을 부드럽게 바꾼다. */
  zoomTo(radius: number) {
    if ((this.zoom?.to ?? this.viewRadius) === radius) return
    this.zoom = { from: this.viewRadius, to: radius, start: this.time }
  }

  /** 내 캐릭터 없이 구경한다. camera 는 매 프레임 비출 칸을 돌려준다. */
  spectate(camera: (deltaMS: number) => Point) {
    this.camera = camera
  }

  setFocus(focus: Point) {
    this.focus = focus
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
    const lines = new Container()
    container.addChild(fill)
    lines.addChild(glow, neon, detail)
    const view: ChunkView = { container, lines, cracked: [], colors: [], goals: [] }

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
          // 다른 색 칸 위에 멈춘 블록은 작게 그려 밑의 색 칸 테두리가 보이게 한다
          const under = withoutBlock(cell)
          const onGoal = cellType(under) === CellType.GOAL
          if (onGoal) view.goals.push(this.makeGoal(container, x, y, cellValue(under)))
          view.colors.push(this.makeColor(container, x, y, cellValue(cell), onGoal ? 0.66 : 1))
          continue
        }
        if (type === CellType.GOAL) {
          view.goals.push(this.makeGoal(container, x, y, cellValue(cell)))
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
          if (v === 1) detail.circle(px + TILE / 2, py + TILE / 2, 2).fill({ color: 0xffffff, alpha: 0.3 })
          if (v === 2) detail.moveTo(px + 8, py + TILE / 2).lineTo(px + TILE - 8, py + TILE / 2).stroke({ width: 1, color: 0xffffff, alpha: 0.3 })
        }
      }
    }

    this.chunkLayer.addChild(container)
    this.wallLineLayer.addChild(lines)
    this.chunkViews.set(chunkKey(cx, cy), view)
    this.refreshColorRange()
  }

  removeChunkView(cx: number, cy: number) {
    const key = chunkKey(cx, cy)
    const view = this.chunkViews.get(key)
    if (!view) return
    view.container.destroy({ children: true })
    view.lines.destroy({ children: true })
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

  private makeColor(parent: Container, x: number, y: number, colorIndex: number, scale: number): ColorView {
    const color = colorOf(Palette.blocks, colorIndex)
    const root = new Container()
    root.pivot.set(TILE / 2)
    root.position.set((x + 0.5) * TILE, (y + 0.5) * TILE)
    root.scale.set(scale)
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

  /** 색 칸: 같은 색 블록이 들어갈 빈 자리. 속을 비우고 모서리만 그려 블록과 구분한다. */
  private makeGoal(parent: Container, x: number, y: number, colorIndex: number): GoalView {
    const color = colorOf(Palette.blocks, colorIndex)
    const root = new Container()
    root.position.set(x * TILE, y * TILE)
    const glow = new Graphics().roundRect(3, 3, TILE - 6, TILE - 6, 6).fill({ color, alpha: 0.3 })
    glow.blendMode = 'add'
    const frame = new Graphics()
    // 모서리 둥글기는 색상 블록(makeColor)과 맞춘다
    const a = 4
    const b = TILE - 4
    const r = 6
    const len = 9
    frame
      .moveTo(a, a + len).lineTo(a, a + r).arcTo(a, a, a + r, a, r).lineTo(a + len, a)
      .moveTo(b - len, a).lineTo(b - r, a).arcTo(b, a, b, a + r, r).lineTo(b, a + len)
      .moveTo(b, b - len).lineTo(b, b - r).arcTo(b, b, b - r, b, r).lineTo(b - len, b)
      .moveTo(a + len, b).lineTo(a + r, b).arcTo(a, b, a, b - r, r).lineTo(a, b - len)
      .stroke({ width: 2.5, color, alpha: 0.95, cap: 'round' })
      .roundRect(TILE / 2 - 4, TILE / 2 - 4, 8, 8, 3)
      .stroke({ width: 1.5, color, alpha: 0.7 })
    root.addChild(glow, frame)
    parent.addChild(root)
    return { glow, phase: Math.random() * Math.PI * 2 }
  }

  /** 블록이 색 칸에 들어간 자리에서 그 색 빛이 한 번 퍼진다. */
  playGoal(at: Point, colorIndex: number) {
    if (this.stalled) return
    this.burst(at, colorOf(Palette.blocks, colorIndex))
  }

  private burst(at: Point, color: number) {
    const half = TILE / 2
    const g = new Graphics()
      .roundRect(-half, -half, TILE, TILE, 7)
      .fill({ color, alpha: 0.35 })
      .stroke({ width: 3, color })
    g.blendMode = 'add'
    g.position.set((at.x + 0.5) * TILE, (at.y + 0.5) * TILE)
    this.trailLayer.addChild(g)
    this.bursts.push({ g, start: this.time })
  }

  /** 화면의 가로/세로 비율 */
  get aspect(): number {
    return this.app.screen.width / this.app.screen.height
  }

  /** 화면 밖의 색상 블록은 흐리게: 그 블록은 지금 움직일 수 없다. */
  private refreshColorRange() {
    for (const view of this.chunkViews.values()) {
      for (const c of view.colors) {
        c.root.alpha = this.camera || onScreen(c, this.myCell, this.viewRadius, this.aspect) ? 1 : 0.3
      }
    }
  }

  // ---------------------------------------------------------------- 에너지 효과

  /** 자외선으로 빛나는 블록 위에 렌즈 플레어를 띄운다. */
  setGlowing(points: Point[]) {
    const keys = new Set(points.map((p) => `${p.x},${p.y}`))
    for (const [key, flare] of this.flares) {
      if (keys.has(key)) continue
      flare.root.destroy({ children: true })
      this.flares.delete(key)
    }
    for (const p of points) {
      const key = `${p.x},${p.y}`
      const cell = this.store.getCell(p.x, p.y)
      if (this.flares.has(key) || cell === undefined || cellType(cell) !== CellType.COLOR) continue
      const flare = new FlareView(colorOf(Palette.blocks, cellValue(cell)))
      this.flareLayer.addChild(flare.root)
      this.flares.set(key, flare)
    }
  }

  /** 지금부터 ms 동안 색상 블록이 멈출 자리를 열화상으로 보여 준다. */
  showThermal(ms: number) {
    this.thermalUntil = this.time + ms
    this.thermalDrawnAt = -Infinity
  }

  /** X선으로 갈 칸을 고르는 동안 갈 수 있는 범위를 보여 준다. */
  setAiming(aiming: boolean) {
    this.aiming = aiming
  }

  /** 순간이동: 떠난 자리와 도착한 자리에서 빛이 퍼진다. 위치는 부르는 쪽이 store 에 먼저 넣는다. */
  /** 출발한 칸에서 가늘어지며 사라지고, 도착한 칸에 엑스레이 윤곽이 비친 다음 나타난다. */
  teleport(id: string, from: Point, to: Point) {
    const view = this.playerViews.get(id)
    if (view?.anim) {
      const { done } = view.anim
      view.anim = undefined
      done()
    }
    this.syncPlayers()
    const moved = this.playerViews.get(id)
    if (!moved) return
    this.endJump(moved)
    if (this.stalled) return
    moved.jump = new XRayJumpView(from, to, this.time, TILE, moved.atom)
    this.playerLayer.addChild(moved.jump.root)
    this.drawJump(moved, this.time)
  }

  private drawJump(view: PlayerView, t: number) {
    const { jump, root, atom, label } = view
    if (!jump) return
    const frame = jump.update(t, atom)
    if (frame.done) {
      this.endJump(view)
      return
    }
    const at = frame.leaving ? jump.from : jump.to
    root.position.set((at.x + 0.5) * TILE, (at.y + 0.5) * TILE)
    atom.root.scale.set(frame.scaleX, frame.scaleY)
    atom.root.alpha = frame.alpha
    label.alpha = frame.alpha
  }

  /** 연출을 끝내거나 중간에 그만두고 원래 모습으로 되돌린다. */
  private endJump(view: PlayerView) {
    if (!view.jump) return
    view.jump.destroy()
    view.jump = undefined
    view.atom.root.scale.set(1)
    view.atom.root.alpha = 1
    view.label.alpha = 1
  }

  /** 이벤트 구역을 그린다. null 이면 지운다. */
  setZone(event: ZoneEvent | null, takingPart: boolean) {
    this.zone?.root.destroy({ children: true })
    this.zone = event && new ZoneView(event, TILE)
    if (this.zone) this.zoneLayer.addChild(this.zone.root)
    this.canCollectEvent = takingPart
  }

  private drawThermal(t: number) {
    if (t >= this.thermalUntil) {
      if (this.thermalDrawnAt !== 0) this.thermalLayer.clear()
      this.thermalDrawnAt = 0
      return
    }
    // 꺼지기 직전 3초는 깜빡여 알린다
    const left = this.thermalUntil - t
    this.thermalLayer.alpha = left < 3000 ? 0.6 + 0.4 * Math.sin(t * 0.012) : 0.88 + 0.12 * Math.sin(t * 0.004)
    if (t - this.thermalDrawnAt < THERMAL_REFRESH_MS) return
    this.thermalDrawnAt = t
    const g = this.thermalLayer.clear()
    for (const view of this.chunkViews.values()) {
      for (const { x, y } of view.colors) {
        if (!onScreen({ x, y }, this.myCell, this.viewRadius, this.aspect)) continue
        const cell = this.store.getCell(x, y)
        if (cell === undefined) continue
        const color = colorOf(Palette.blocks, cellValue(cell))
        // 블록을 골랐으면 그 블록의 자리만 또렷하게 남긴다
        const focus = !this.selected || (this.selected.x === x && this.selected.y === y) ? 1 : 0.25
        const [bx, by] = [(x + 0.5) * TILE, (y + 0.5) * TILE]
        for (const { at, scores } of blockStops(this.store, { x, y })) {
          const [px, py] = [(at.x + 0.5) * TILE, (at.y + 0.5) * TILE]
          g.moveTo(bx, by).lineTo(px, py).stroke({ width: 5, color: Palette.heat[0], alpha: 0.09 * focus })
          Palette.heat.forEach((heat, i) => g.circle(px, py, 15 - i * 4).fill({ color: heat, alpha: (0.2 + i * 0.1) * focus }))
          // 테두리 색으로 어느 블록의 자리인지 알 수 있다
          g.roundRect(px - 12, py - 12, 24, 24, 6).stroke({ width: scores ? 3 : 1.5, color: scores ? 0xffffff : color, alpha: focus })
        }
      }
    }
  }

  private drawAim(t: number) {
    this.aimArea.clear()
    if (!this.aiming) return
    const half = viewHalf(this.viewRadius, this.aspect)
    // 화면 가장자리에서 테두리가 잘리지 않게 조금 안쪽에 그린다
    const [w, h] = [half.x * TILE - 3, half.y * TILE - 3]
    this.aimArea
      .rect((this.myCell.x + 0.5) * TILE - w, (this.myCell.y + 0.5) * TILE - h, w * 2, h * 2)
      .fill({ color: Palette.xray, alpha: 0.06 })
      .stroke({ width: 2, color: Palette.xray, alpha: 0.55 + 0.35 * Math.sin(t * 0.006) })
  }

  // ---------------------------------------------------------------- 재화

  syncCrystals() {
    for (const [key, g] of this.crystalViews) {
      const [x, y] = key.split(',').map(Number)
      if (!this.store.hasCrystal(x, y)) {
        g.destroy()
        this.crystalViews.delete(key)
      }
    }
    for (const key of [...this.store.crystals, ...this.store.eventCrystals]) {
      const ofEvent = this.store.eventCrystals.has(key)
      const alpha = ofEvent && !this.canCollectEvent ? 0.35 : 1
      const drawn = this.crystalViews.get(key)
      if (drawn) {
        drawn.alpha = alpha
        continue
      }
      const color = ofEvent ? Palette.zone : Palette.crystal
      const [x, y] = key.split(',').map(Number)
      const g = new Graphics()
        .circle(0, 0, 9).fill({ color, alpha: 0.18 })
        .poly([0, -7, 5, 0, 0, 7, -5, 0]).fill({ color, alpha: 0.95 })
        .poly([0, -7, 5, 0, 0, 0]).fill({ color: 0xffffff, alpha: 0.6 })
      g.position.set(x * TILE + TILE / 2, y * TILE + TILE / 2)
      g.alpha = alpha
      this.crystalLayer.addChild(g)
      this.crystalViews.set(key, g)
    }
  }

  // ---------------------------------------------------------------- 플레이어

  syncPlayers() {
    for (const [id, view] of this.playerViews) {
      if (!this.store.players.has(id)) {
        view.jump?.destroy()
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
        view.atom.setElement(player.element, this.time)
      }
      if (view) {
        this.setElectrons(view, player.electrons)
        view.atom.setLook(player.look)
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
    const atom = new AtomView(color, isMe, player.element, player.electrons, player.look)
    root.addChild(atom.root)
    const label = new Text({
      text: player.name,
      style: { fill: isMe ? 0xffffff : 0xcfc6ff, fontSize: 11, fontFamily: 'system-ui, sans-serif', fontWeight: '600' },
    })
    label.anchor.set(0.5, 1)
    label.position.set(0, -atom.top - 4)
    root.addChild(label)
    this.playerLayer.addChild(root)
    const view: PlayerView = { root, atom, label, x: player.x, y: player.y }
    this.placePlayer(view)
    return view
  }

  private setElectrons(view: PlayerView, electrons: number) {
    view.atom.setElectrons(electrons)
    view.label.y = -view.atom.top - 4
  }

  /**
   * 서버가 계산한 결과대로 미끄러지는 연출. 출발 칸부터 도착 칸까지 빛 이펙트가 남는다.
   */
  animateMove(id: string, from: Point, to: Point, done: () => void = () => {}, slow?: { durationMs: number; ease: Ease }) {
    const view = this.playerViews.get(id)
    if (!view) {
      done()
      return
    }
    if (view.anim) {
      if (this.time - view.anim.start < BACKLOG_MS) this.dropTrail(view.anim)
      view.anim.done()
      view.anim = undefined
    }
    this.endJump(view)
    const cells = Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
    if (cells === 0 || this.stalled) {
      view.x = to.x
      view.y = to.y
      const player = this.store.players.get(id)
      if (player) view.atom.setElement(player.element, this.time)
      done()
      return
    }
    view.x = from.x
    view.y = from.y
    view.anim = { from, to, start: this.time, duration: slow?.durationMs ?? Math.min(70 + cells * 16, 260), ease: slow?.ease ?? easeOut, done }
    const blocked = (x: number, y: number) => {
      const c = this.store.getCell(x, y)
      return c === undefined || isSolid(c)
    }
    const glow = new GlowTrail(from, to, TILE, blocked, this.store.players.get(id)?.look.trail === 1, slow === undefined)
    this.trailLayer.addChild(glow.root)
    this.trails.push({ glow, view, anim: view.anim })
  }

  private dropTrail(anim: PlayerView['anim']) {
    this.trails = this.trails.filter((trail) => {
      if (trail.anim !== anim) return true
      trail.glow.destroy()
      return false
    })
  }

  /**
   * 화면이 멈춰 있는지. 다른 탭을 보는 동안에도 이벤트는 계속 오는데, 그때 연출을 만들어 두면
   * 돌아온 순간 한꺼번에 재생되어 렉이 걸린다.
   */
  private get stalled(): boolean {
    return document.hidden || performance.now() - this.drawnAt > STALLED_MS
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

  /** 칸의 화면 위치(왼쪽 위)와 크기. 맵 위에 안내 글자를 띄울 때 쓴다. */
  cellOnScreen(p: Point): { x: number; y: number; size: number } {
    const size = TILE * this.scale
    return { x: this.world.x + p.x * size, y: this.world.y + p.y * size, size }
  }

  setBackdrop(backdrop: Backdrop) {
    this.backdrop = backdrop
    this.app.stage.addChildAt(backdrop.root, this.app.stage.getChildIndex(this.world))
  }

  /** 막혀 있던 칸이 열린 자리에서 빛이 퍼진다. */
  playOpen(at: Point) {
    this.burst(at, 0xffffff)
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
    this.drawnAt = performance.now()
    this.time += deltaMS
    const t = this.time

    if (this.zoom) {
      const k = Math.min(1, (t - this.zoom.start) / ZOOM_MS)
      this.viewRadius = this.zoom.from + (this.zoom.to - this.zoom.from) * k * k * (3 - 2 * k)
      if (k >= 1) this.zoom = null
      this.updateScale()
      this.refreshColorRange()
    }

    // 이동 애니메이션
    for (const [id, view] of this.playerViews) {
      const anim = view.anim
      if (anim) {
        const k = Math.min(1, (t - anim.start) / anim.duration)
        const e = anim.ease(k)
        view.x = anim.from.x + (anim.to.x - anim.from.x) * e
        view.y = anim.from.y + (anim.to.y - anim.from.y) * e
        if (k >= 1) {
          view.anim = undefined
          // 업그레이드는 도착한 다음에 보여 준다
          const player = this.store.players.get(id)
          if (player) view.atom.setElement(player.element, t)
          anim.done()
        }
      }
      view.atom.update(t)
      this.placePlayer(view)
      this.drawJump(view, t)
    }

    // 이동 빛
    this.trails = this.trails.filter((trail) => this.drawTrail(trail, t))

    // 색 칸에 들어간 빛
    this.bursts = this.bursts.filter(({ g, start }) => {
      const k = (t - start) / BURST_MS
      if (k >= 1) {
        g.destroy()
        return false
      }
      g.scale.set(1 + 1.6 * (1 - Math.pow(1 - k, 3)))
      g.alpha = 1 - k
      return true
    })

    const center = this.cameraCenter(deltaMS)
    if (center) {
      const { width, height } = this.app.screen
      const camX = (center.x + 0.5) * TILE
      const camY = (center.y + 0.5) * TILE
      this.world.position.set(width / 2 - camX * this.scale, height / 2 - camY * this.scale)
      this.stars.update(camX, camY, this.scale, width, height)
      this.parallax.update(camX, camY, this.scale, width, height)
      this.backdrop?.update(t, { x: this.world.x, y: this.world.y, cell: TILE * this.scale, width, height, center })
      for (const [key, flare] of this.flares) {
        const [x, y] = key.split(',').map(Number)
        flare.update(t, (x + 0.5) * TILE, (y + 0.5) * TILE, camX, camY)
      }
    }

    // 벽 색 필터: 지금 화면에 보이는 영역 전체
    this.wallTint.update(t, this.world.x, this.world.y, this.scale)
    const { width, height } = this.app.screen
    this.wallFilterArea.x = -this.world.x / this.scale
    this.wallFilterArea.y = -this.world.y / this.scale
    this.wallFilterArea.width = width / this.scale
    this.wallFilterArea.height = height / this.scale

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
      for (const c of view.goals) {
        c.glow.alpha = 0.5 + 0.3 * Math.sin(t * 0.003 + c.phase)
      }
    }
    for (const g of this.crystalViews.values()) {
      g.rotation = Math.sin(t * 0.002 + g.x) * 0.35
      g.scale.set(0.9 + 0.1 * Math.sin(t * 0.005 + g.y))
    }

    this.zone?.update(t, performance.now())
    this.drawThermal(t)
    this.drawAim(t)

    // 선택한 색상 블록 테두리
    this.selection.clear()
    if (this.selected) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.01)
      this.selection
        .rect(this.selected.x * TILE - 1, this.selected.y * TILE - 1, TILE + 2, TILE + 2)
        .stroke({ width: 2.5, color: 0xffffff, alpha: 0.5 + 0.5 * pulse })
    }
  }

  /** 화면 가운데에 놓을 칸. 게임 중에는 내 캐릭터에 고정된다. */
  private cameraCenter(deltaMS: number): Point | undefined {
    if (!this.camera) {
      const me = this.myId ? this.playerViews.get(this.myId) : undefined
      if (!me?.jump) return me
      const { from, to, frame } = me.jump
      return { x: from.x + (to.x - from.x) * frame.camera, y: from.y + (to.y - from.y) * frame.camera }
    }
    const at = this.camera(deltaMS)
    const { width, height } = this.app.screen
    return {
      x: at.x + ((0.5 - this.focus.x) * width) / this.scale / TILE,
      y: at.y + ((0.5 - this.focus.y) * height) / this.scale / TILE,
    }
  }

  /** @return 계속 그려야 하면 true */
  private drawTrail(trail: Trail, t: number): boolean {
    if (trail.view.root.destroyed) {
      trail.glow.destroy()
      return false
    }
    if (trail.view.anim !== trail.anim) trail.glow.stop(trail.anim!.to)
    return trail.glow.update(t, trail.view.anim === trail.anim ? trail.view : null)
  }
}
