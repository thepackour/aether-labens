import type { Direction, MyPlayer, Point } from '../api/types'
import { CellType, cellType, cellValue, makeCell, withBlock, withoutBlock } from '../game/cell'
import { colorOf, Palette } from '../game/palette'
import { ChunkStore, pointKey } from '../game/ChunkStore'
import type { HudState } from '../game/GameController'
import { GameScene } from '../game/GameScene'
import { bindInput } from '../game/input'
import { DEFAULT_LOOK } from '../game/look'
import { slideBlock, slidePlayer, STEP } from '../game/slide'
import { canReachGoal } from './blockPath'
import { FluxLines } from './FluxLines'
import { exitEase } from './exitEase'
import { CHUNK_SIZE, EXIT_CELLS, parseMap, TUTORIAL_MAP } from './map'
import { CLUSTER_YIELD, DARK_ENERGY_PRICE, FUSION_COST, TutorialShop } from './shop'
import { NOTHING_DONE, type Progress } from './steps'

const VIEW_RADIUS = 10
const DAILY_MOVES = 10
const EMPTY = makeCell(CellType.EMPTY, 0)
/** 색 칸에 들어가는 빛을 보고 나서 다음 안내로 넘어간다 */
const SCORE_PAUSE_MS = 900
const RESET_PAUSE_MS = 700
/** 이 거리 안에 들어오면 안내를 띄운다 */
const NEAR_CELLS = 3
/** 벽 없는 공간을 끝없이 미끄러지는 시간 */
export const EXIT_MS = 3200

/** 서버 없이 브라우저 안에서만 도는 튜토리얼 한 판. 그리기와 입력은 본 게임 것을 그대로 쓴다. */
export class TutorialGame {
  readonly shop: TutorialShop
  private readonly map = parseMap(TUTORIAL_MAP)
  private readonly store = new ChunkStore(CHUNK_SIZE)
  private readonly scene = new GameScene(this.store)
  private unbindInput: (() => void) | null = null
  private me: MyPlayer
  private progress: Progress = NOTHING_DONE
  private busy = false
  private queued: Direction | null = null
  private paused = false
  private stopped = false
  private timers = new Set<number>()
  private messageTimer: number | undefined
  private hud: HudState

  constructor(
    player: Pick<MyPlayer, 'name' | 'colorIndex'> | null,
    private readonly on: {
      hud: (state: HudState) => void
      progress: (progress: Progress) => void
      /** 열린 오른쪽으로 미끄러져 나가기 시작했다 */
      exit: () => void
    },
  ) {
    this.me = {
      id: 'tutorial',
      name: player?.name ?? '',
      colorIndex: player?.colorIndex ?? 0,
      ...this.map.start,
      element: 1,
      electrons: 0,
      look: DEFAULT_LOOK,
      crystals: 0,
      fusionCost: FUSION_COST,
      fusionPaid: 0,
      colorMovesLeft: DAILY_MOVES,
      colorMovesMax: DAILY_MOVES,
      viewRadius: VIEW_RADIUS,
      energy: {},
      glowing: [],
      xrayLeft: 0,
      thermalMs: 0,
      newAchievements: [],
      googleLinked: false,
    }
    this.hud = {
      me: this.me,
      world: null,
      connection: 'open',
      selectedBlock: null,
      nearbyPlayers: 0,
      message: null,
      aiming: false,
      thermalUntil: 0,
      zoneEvent: null,
      expanded: null,
    }
    this.shop = new TutorialShop(
      { get: () => this.me, set: (me) => this.setMe(me) },
      {
        fused: () => {
          this.done('fused')
          this.checkGathered() // 색상 블록을 치우고 미리 모아 뒀을 수 있다
        },
        expanded: () => this.done('expanded'),
      },
    )
  }

  async start(host: HTMLElement) {
    for (const chunk of this.map.chunks) this.store.putChunk(chunk)
    this.store.players.set(this.me.id, this.me)
    await this.scene.init(host)
    if (this.stopped) {
      this.scene.destroy()
      return
    }
    this.scene.setViewRadius(VIEW_RADIUS)
    this.scene.setMe(this.me.id)
    for (const { cx, cy } of this.map.chunks) this.scene.renderChunk(cx, cy)
    this.scene.syncCrystals()
    this.scene.syncPlayers()
    this.unbindInput = bindInput(this.scene.canvas, {
      direction: (d) => this.onDirection(d),
      tap: (x, y) => this.onTap(x, y),
      cancel: () => this.select(null),
      enabled: () => !this.paused,
    })
    this.updateHud({})
  }

  stop() {
    this.stopped = true
    this.unbindInput?.()
    this.scene.destroy()
    window.clearTimeout(this.messageTimer)
    for (const t of this.timers) window.clearTimeout(t)
  }

  /** 상점이나 버튼을 안내하는 동안에는 캐릭터가 움직이지 않는다. */
  setPaused(paused: boolean) {
    this.paused = paused
    if (paused) this.queued = null
  }

  /** 핵융합에 필요한 것을 확인했다 */
  confirm() {
    this.done('checked')
  }

  /** 맨 오른쪽 벽을 없애고 그 너머를 벽 없는 공간으로 연다. */
  openEast() {
    // 마지막 청크에서 맵 밖으로 남는 열도 비운다
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = this.map.width; x < this.map.chunks.length * CHUNK_SIZE; x++) this.store.setCell(x, y, EMPTY)
    }
    for (const chunk of this.map.space) this.store.putChunk(chunk)
    for (const p of this.map.east) this.store.setCell(p.x, p.y, EMPTY)
    for (const { cx, cy } of this.store.chunks.values()) this.scene.renderChunk(cx, cy)
    for (const p of this.map.east) this.scene.playOpen(p)
    this.scene.setBackdrop(new FluxLines(this.map.width))
  }

  /** 가까이 있는 안내할 것. 없으면 null */
  near(kind: 'crystal' | 'crack' | 'block'): Point | null {
    let best: Point | null = null
    let bestDistance = NEAR_CELLS + 1
    for (let y = this.me.y - NEAR_CELLS; y <= this.me.y + NEAR_CELLS; y++) {
      for (let x = this.me.x - NEAR_CELLS; x <= this.me.x + NEAR_CELLS; x++) {
        const distance = Math.max(Math.abs(x - this.me.x), Math.abs(y - this.me.y))
        if (distance < bestDistance && this.is(kind, x, y)) {
          best = { x, y }
          bestDistance = distance
        }
      }
    }
    return best
  }

  private is(kind: 'crystal' | 'crack' | 'block', x: number, y: number) {
    if (kind === 'crystal') return this.store.hasCrystal(x, y)
    const cell = this.store.getCell(x, y)
    return cell !== undefined && cellType(cell) === (kind === 'crack' ? CellType.CRACKED : CellType.COLOR)
  }

  has(kind: 'crystal' | 'crack' | 'block', p: Point) {
    return this.is(kind, p.x, p.y)
  }

  /** 색상 블록이 지금 있는 자리. 색 칸에 들어갔으면 null */
  colorBlock(): Point | null {
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = 0; x < this.map.width; x++) if (this.is('block', x, y)) return { x, y }
    }
    return null
  }

  /** 금 간 블록에 남은 충돌 횟수 */
  hitsLeft(p: Point): number {
    return cellValue(this.store.getCell(p.x, p.y) ?? 0)
  }

  cellOnScreen(p: Point) {
    return this.scene.cellOnScreen(p)
  }

  // ------------------------------------------------------------ 입력

  private onDirection(direction: Direction) {
    if (this.paused || this.stopped) return
    if (this.busy) {
      this.queued = direction
      return
    }
    this.busy = true
    const action = this.hud.selectedBlock ? this.moveBlock(this.hud.selectedBlock, direction) : this.movePlayer(direction)
    void action.finally(() => {
      this.busy = false
      const next = this.queued
      this.queued = null
      if (next) this.onDirection(next)
    })
  }

  private async movePlayer(direction: Direction) {
    const from = { x: this.me.x, y: this.me.y }
    const { to, passed, hit } = slidePlayer(this.store, from, direction)
    if (!passed.length) return
    if (to.x >= this.map.width) {
      // 벽이 없는 공간에서는 멈추지 않는다
      this.setPaused(true)
      this.on.exit()
      const out = { x: this.map.width + EXIT_CELLS, y: to.y }
      this.setMe({ ...this.me, ...out })
      this.scene.animateMove(this.me.id, from, out, undefined, { durationMs: EXIT_MS, ease: exitEase })
      return
    }
    const collected = passed.filter((p) => this.store.hasCrystal(p.x, p.y))
    for (const p of collected) this.store.takeCrystal(p.x, p.y)
    this.setMe({ ...this.me, ...to, crystals: this.me.crystals + collected.length })
    if (collected.length) this.toast(`에테르 결정 +${collected.length}`)
    const broken = this.hit(hit)
    await new Promise<void>((resolve) => this.scene.animateMove(this.me.id, from, to, resolve))
    this.scene.syncCrystals()
    this.scene.syncPlayers()
    this.done('moved')
    if (collected.length) this.done('collected')
    if (broken) this.done('cracked')
    this.checkGathered()
  }

  private checkGathered() {
    if (this.progress.fused && this.me.crystals >= DARK_ENERGY_PRICE) this.done('gathered')
  }

  /** @return 부서졌으면 true */
  private hit(p: Point): boolean {
    const cell = this.store.getCell(p.x, p.y)
    if (cell === undefined || cellType(cell) !== CellType.CRACKED) return false
    const left = cellValue(cell) - 1
    this.setCell(p, left > 0 ? makeCell(CellType.CRACKED, left) : EMPTY)
    return left <= 0
  }

  private async moveBlock(block: Point, direction: Direction) {
    const cell = this.store.getCell(block.x, block.y)!
    const { at, scores } = slideBlock(this.store, block, direction)
    if (pointKey(at.x, at.y) === pointKey(block.x, block.y)) return
    this.setMe({ ...this.me, colorMovesLeft: Math.max(0, this.me.colorMovesLeft - 1) })
    this.setCell(block, withoutBlock(cell))
    if (scores) {
      this.setCell(at, EMPTY)
      this.select(null)
      this.scene.playGoal(at, cellValue(cell))
      // 핵융합을 바로 배울 수 있게 입자를 살 결정이 모자라지 않을 만큼 준다
      const gained = Math.max(CLUSTER_YIELD, FUSION_COST - this.me.crystals)
      this.toast(`에테르 결정 +${gained}`)
      this.setMe({ ...this.me, crystals: this.me.crystals + gained })
      this.later(SCORE_PAUSE_MS, () => this.done('scored'))
      return
    }
    this.setCell(at, withBlock(this.store.getCell(at.x, at.y)!, cellValue(cell)))
    const [dx, dy] = STEP[direction]
    if (this.hit({ x: at.x + dx, y: at.y + dy })) this.done('cracked')
    this.select(at)
    if (canReachGoal(this.store, at)) return
    // 어떻게 밀어도 색 칸에 못 넣는 자리에 갇혔으면 처음 자리로 되돌린다
    await new Promise<void>((resolve) => this.later(RESET_PAUSE_MS, resolve))
    const home = this.blockHome()
    this.setCell(at, withoutBlock(this.store.getCell(at.x, at.y)!))
    this.setCell(home, withBlock(EMPTY, cellValue(cell)))
    this.select(null)
    this.scene.playOpen(home, colorOf(Palette.blocks, cellValue(cell)))
  }

  /** 색상 블록의 처음 자리. 플레이어가 거기 서 있으면 왼쪽 칸. */
  private blockHome(): Point {
    const { x, y } = this.map.block
    return x === this.me.x && y === this.me.y ? { x: x - 1, y } : { x, y }
  }

  private onTap(sx: number, sy: number) {
    if (this.paused) return
    const cell = this.scene.screenToCell(sx, sy)
    const { selectedBlock } = this.hud
    const same = selectedBlock?.x === cell.x && selectedBlock.y === cell.y
    this.select(!same && this.is('block', cell.x, cell.y) ? cell : null)
  }

  // ------------------------------------------------------------ 상태

  private done(what: keyof Progress) {
    if (this.stopped || this.progress[what]) return
    this.progress = { ...this.progress, [what]: true }
    this.on.progress(this.progress)
  }

  private setCell(p: Point, cell: number) {
    if (this.store.setCell(p.x, p.y, cell)) this.scene.cellChanged(p.x, p.y)
  }

  private setMe(me: MyPlayer) {
    const evolved = me.element !== this.me.element
    this.me = me
    this.store.players.set(me.id, me)
    if (evolved) this.scene.syncPlayers()
    this.updateHud({ me })
  }

  private select(p: Point | null) {
    this.scene.setSelection(p)
    this.updateHud({ selectedBlock: p })
  }

  private later(ms: number, run: () => void) {
    const timer = window.setTimeout(() => {
      this.timers.delete(timer)
      run()
    }, ms)
    this.timers.add(timer)
  }

  private toast(message: string) {
    window.clearTimeout(this.messageTimer)
    this.updateHud({ message })
    this.messageTimer = window.setTimeout(() => this.updateHud({ message: null }), 2200)
  }

  private updateHud(patch: Partial<HudState>) {
    this.hud = { ...this.hud, ...patch }
    this.on.hud(this.hud)
  }
}
