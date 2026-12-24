import { api, ApiError } from '../api/client'
import { GameStream } from '../api/stream'
import type {
  BlockMovedEvent,
  BlockScoredEvent,
  CellChange,
  Direction,
  MyPlayer,
  PlayerInfo,
  PlayerMovedEvent,
  PlayerTeleportedEvent,
  Point,
  WorldExpandedEvent,
  WorldInfo,
  ZoneCollectedEvent,
  ZoneEventState,
} from '../api/types'
import { atomOf } from './atom'
import { CellType, cellType, cellValue } from './cell'
import { ChunkStore, chunkKey, pointKey } from './ChunkStore'
import { GameScene } from './GameScene'
import { bindInput } from './input'
import type { EnergyId } from '../shop/items'
import { toZoneEvent, withCount, type ZoneEvent } from './zoneEvent'

/** 끝난 이벤트의 결과를 보여 주는 시간 */
const RESULT_MS = 8000

export interface HudState {
  me: MyPlayer | null
  world: WorldInfo | null
  connection: 'connecting' | 'open' | 'reconnecting' | 'closed'
  selectedBlock: Point | null
  nearbyPlayers: number
  message: string | null
  /** X선으로 갈 칸을 고르는 중 */
  aiming: boolean
  /** 열화상이 꺼지는 때(performance.now 기준). 꺼져 있으면 0 */
  thermalUntil: number
  /** 열린 구역 이벤트. 끝난 뒤에도 결과를 잠시 남겨 둔다 */
  zoneEvent: ZoneEvent | null
  /** 방금 맵이 넓어졌으면 새 크기 */
  expanded: WorldExpandedEvent | null
}

/**
 * 게임 한 판을 굴린다: API·SSE 로 받은 상태를 ChunkStore 에 넣고 GameScene 으로 그린다.
 * 클라이언트는 방향만 보내고, 서버가 계산한 결과를 그대로 그린다.
 */
export class GameController {
  private store!: ChunkStore
  private scene!: GameScene
  private stream: GameStream | null = null
  private unbindInput: (() => void) | null = null
  private me: MyPlayer | null = null
  private world: WorldInfo | null = null
  private busy = false
  private queued: Direction | null = null
  private selected: Point | null = null
  private loadingChunks = new Set<string>()
  private messageTimer: number | undefined
  private hud: HudState = {
    me: null,
    world: null,
    connection: 'connecting',
    selectedBlock: null,
    nearbyPlayers: 0,
    message: null,
    aiming: false,
    thermalUntil: 0,
    zoneEvent: null,
    expanded: null,
  }
  /** 화면에 반영한 마지막 구역 이벤트의 SSE ID */
  private zoneEventId = 0
  private zoneTimer: number | undefined
  private paused = false
  private aiming = false
  /** 맵이 넓어진 이벤트 ID. 그보다 먼저 찍힌 청크에는 헐린 벽이 남아 있다. */
  private expandedAt = 0

  constructor(
    private readonly token: string,
    private readonly onHud: (state: HudState) => void,
    private readonly onSessionLost: () => void,
  ) {}

  async start(host: HTMLElement) {
    this.world = await api.world()
    this.store = new ChunkStore(this.world.chunkSize)
    this.scene = new GameScene(this.store)
    await this.scene.init(host)
    this.scene.setViewRadius(this.world.viewRadius)
    this.updateHud({ world: this.world })

    this.unbindInput = bindInput(this.scene.canvas, {
      direction: (d) => this.onDirection(d),
      tap: (x, y) => this.onTap(x, y),
      cancel: () => {
        this.setAiming(false)
        this.select(null)
      },
      enabled: () => !this.paused,
    })

    this.stream = new GameStream(
      this.token,
      (type, id, data) => this.onEvent(type, id, data),
      (status) => this.onStreamStatus(status),
    )
    this.stream.open()
  }

  /** 구글 계정에 저장했다. 위치·점수는 그대로라 표시만 바꾼다. */
  markGoogleLinked() {
    if (!this.me) return
    this.me = { ...this.me, googleLinked: true }
    this.updateHud({ me: this.me })
    this.toast('진행도를 구글 계정에 저장했어요')
  }

  /** 상점이 떠 있는 동안 키보드로 캐릭터가 움직이지 않게 한다. */
  setPaused(paused: boolean) {
    this.paused = paused
    if (paused) this.setAiming(false)
  }

  /** 상점에서 산 결과처럼, 위치는 그대로고 가진 것만 바뀌었을 때. */
  applyPurchase(me: MyPlayer) {
    this.setMe(me)
    this.scene.syncPlayers()
  }

  async bet(stake: number, crystals: number) {
    try {
      await api.bet(stake, crystals)
    } catch (e) {
      this.handleError(e)
    }
  }

  useEnergy(id: EnergyId) {
    if (id !== 'xray') {
      void this.spend(id)
      return
    }
    if (!this.aiming && this.me?.xrayLeft === 0) {
      this.toast('X선 에너지는 하루에 2번만 쓸 수 있어요.')
      return
    }
    this.setAiming(!this.aiming)
  }

  private async spend(id: EnergyId, target?: Point) {
    if (this.busy || !this.me) return
    this.busy = true
    const before = this.me
    try {
      const result = await api.useItem(id, target, this.scene.aspect)
      for (const c of result.collected) this.store.takeCrystal(c.x, c.y)
      this.setMe(result.me)
      if (id === 'xray') {
        this.setAiming(false)
        this.scene.syncCrystals()
        this.scene.teleport(result.me.id, result.from, result.me)
        void this.ensureChunksAround(result.me)
      } else if (id === 'radio') {
        this.toast(`블록 이동 +${result.me.colorMovesLeft - before.colorMovesLeft}`)
      } else if (id === 'ultraviolet') {
        this.toast('빛나는 블록을 색 칸에 넣으면 점수 +2')
      }
    } catch (e) {
      this.handleError(e)
    } finally {
      this.busy = false
      const next = this.queued
      this.queued = null
      if (next) this.onDirection(next)
    }
  }

  private setAiming(aiming: boolean) {
    if (this.aiming === aiming) return
    this.aiming = aiming
    if (aiming) this.select(null)
    this.scene.setAiming(aiming)
    this.updateHud({ aiming })
  }

  /** 서버가 준 내 상태를 화면 곳곳에 반영한다. */
  private setMe(me: MyPlayer) {
    this.me = me
    const info = this.store.players.get(me.id)
    if (info) this.store.players.set(me.id, this.toInfo(me))
    this.scene.zoomTo(me.viewRadius)
    this.scene.setGlowing(me.glowing)
    this.scene.showThermal(me.thermalMs)
    this.updateHud({ me, thermalUntil: me.thermalMs > 0 ? performance.now() + me.thermalMs : 0 })
  }

  /** 내가 움직이지 않았는데 가진 것이나 업적이 바뀌었을 때 다시 맞춘다. 예: 다른 플레이어가 내 빛나는 블록을 옮겼다. */
  private async refreshItems() {
    try {
      const { crystals, colorMovesLeft, energy, glowing, newAchievements } = await api.me()
      if (this.me) this.setMe({ ...this.me, crystals, colorMovesLeft, energy, glowing, newAchievements, thermalMs: Math.max(0, this.hud.thermalUntil - performance.now()) })
    } catch {
      // 다음 이동 응답에서 맞춰진다
    }
  }

  stop() {
    this.stream?.close()
    this.unbindInput?.()
    this.scene?.destroy()
    window.clearTimeout(this.messageTimer)
    window.clearTimeout(this.zoneTimer)
  }

  // ------------------------------------------------------------ 동기화

  /** 처음 연결했거나, 너무 오래 끊겨서 통째로 다시 받아야 할 때. */
  private async resync() {
    this.expandedAt = 0 // 서버가 다시 켜졌으면 이벤트 ID 도 처음부터 센다
    try {
      this.world = await api.world() // 끊긴 사이 맵이 넓어졌을 수 있다
      this.updateHud({ world: this.world })
      this.me = await api.me()
    } catch (e) {
      this.handleError(e)
      return
    }
    this.scene.setMe(this.me.id)
    this.store.clear()
    this.store.players.set(this.me.id, this.toInfo(this.me))
    this.scene.setViewRadius(this.me.viewRadius)
    this.scene.syncPlayers()
    this.setMe(this.me)
    this.zoneEventId = 0 // 서버가 다시 켜졌으면 ID 도 처음부터 다시 시작한다
    void this.refreshZone()
    await this.ensureChunksAround(this.me, true)
  }

  private onExpanded(eventId: number, e: WorldExpandedEvent) {
    if (!this.world) return
    this.expandedAt = eventId
    this.world = { ...this.world, ...e }
    this.updateHud({ world: this.world, expanded: e })
    if (!this.me) return
    // 맞닿은 벽이 헐렸으니 받아 둔 청크를 새로 받는다. 화면 밖의 먼 청크는 버려서 다가갈 때 받게 한다.
    const [mcx, mcy] = this.store.chunkOf(this.me.x, this.me.y)
    for (const chunk of [...this.store.chunks.values()]) {
      if (Math.abs(chunk.cx - mcx) > 1 || Math.abs(chunk.cy - mcy) > 1) {
        this.store.removeChunk(chunk.cx, chunk.cy)
        this.scene.removeChunkView(chunk.cx, chunk.cy)
      }
    }
    void this.ensureChunksAround(this.me, true)
  }

  dismissExpanded() {
    this.updateHud({ expanded: null })
  }

  private async fetchChunk(cx: number, cy: number) {
    let data = await api.chunk(cx, cy)
    while (data.lastEventId < this.expandedAt) data = await api.chunk(cx, cy)
    return data
  }

  /** 내 주변 3x3 청크를 받아 두고, 멀어진 청크는 버린다. */
  private async ensureChunksAround(p: Point, force = false) {
    if (!this.world) return
    const [mcx, mcy] = this.store.chunkOf(p.x, p.y)
    for (const chunk of [...this.store.chunks.values()]) {
      if (Math.abs(chunk.cx - mcx) > 2 || Math.abs(chunk.cy - mcy) > 2) {
        this.store.removeChunk(chunk.cx, chunk.cy)
        this.scene.removeChunkView(chunk.cx, chunk.cy)
      }
    }
    const loads: Promise<void>[] = []
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = mcx + dx
        const cy = mcy + dy
        if (cx < 0 || cy < 0 || cx >= this.world.widthChunks || cy >= this.world.heightChunks) continue
        const key = chunkKey(cx, cy)
        if ((!force && this.store.hasChunk(cx, cy)) || this.loadingChunks.has(key)) continue
        this.loadingChunks.add(key)
        loads.push(
          this.fetchChunk(cx, cy)
            .then((data) => {
              this.store.putChunk(data)
              this.scene.renderChunkAndNeighbors(cx, cy)
            })
            .finally(() => this.loadingChunks.delete(key)),
        )
      }
    }
    await Promise.allSettled(loads)
    this.dropFarPlayers()
    this.scene.syncCrystals()
    this.scene.syncPlayers()
    if (this.me) this.scene.setGlowing(this.me.glowing) // 블록 색은 청크를 받아야 알 수 있다
    this.updateHud({})
  }

  private dropFarPlayers() {
    if (!this.me) return
    const [mcx, mcy] = this.store.chunkOf(this.me.x, this.me.y)
    for (const p of [...this.store.players.values()]) {
      if (p.id === this.me.id) continue
      const [cx, cy] = this.store.chunkOf(p.x, p.y)
      if (Math.abs(cx - mcx) > 2 || Math.abs(cy - mcy) > 2) this.store.players.delete(p.id)
    }
  }

  private onEvent(type: string, id: number, data: unknown) {
    switch (type) {
      case 'hello':
      case 'resync':
        void this.resync()
        return
      case 'world-expanded':
        this.onExpanded(id, data as WorldExpandedEvent)
        return
      case 'player-joined': {
        const p = data as PlayerInfo
        this.store.players.set(p.id, p)
        if (this.me && p.id === this.me.id) {
          this.me = { ...this.me, x: p.x, y: p.y }
        }
        this.scene.syncPlayers()
        break
      }
      case 'player-updated': {
        const p = data as PlayerInfo
        if (p.id === this.me?.id) return // 내 상태는 응답으로 이미 반영했다
        this.store.players.set(p.id, p)
        this.scene.syncPlayers()
        break
      }
      case 'player-teleported': {
        const { from, collected, ...p } = data as PlayerTeleportedEvent
        if (p.id === this.me?.id) return
        for (const c of collected) this.store.takeCrystal(c.x, c.y)
        this.scene.syncCrystals()
        this.store.players.set(p.id, p)
        this.scene.teleport(p.id, from, p)
        break
      }
      case 'player-left': {
        const { id: playerId } = data as { id: string }
        if (playerId !== this.me?.id) this.store.players.delete(playerId)
        this.scene.syncPlayers()
        break
      }
      case 'player-moved': {
        const e = data as PlayerMovedEvent
        if (e.id === this.me?.id) return // 내 이동은 응답으로 이미 그렸다
        for (const c of e.collected) this.store.takeCrystal(c.x, c.y)
        this.scene.syncCrystals()
        const info: PlayerInfo = { id: e.id, name: e.name, colorIndex: e.colorIndex, score: e.score, element: e.element, electrons: e.electrons, look: e.look, x: e.from.x, y: e.from.y }
        if (!this.store.players.has(e.id)) {
          this.store.players.set(e.id, info)
          this.scene.syncPlayers()
        }
        this.store.players.set(e.id, { ...info, x: e.to.x, y: e.to.y })
        this.scene.animateMove(e.id, e.from, e.to)
        break
      }
      case 'cell-changed': {
        const c = data as CellChange
        if (this.store.isStale(c, id)) return
        this.applyCell(c)
        break
      }
      case 'block-moved': {
        const e = data as BlockMovedEvent
        if (!this.store.isStale(e.from, id)) this.applyCell({ ...e.from, cell: 0 })
        if (!this.store.isStale(e.to, id)) this.applyCell({ ...e.to, cell: e.cell })
        if (e.by !== this.me?.id && this.isGlowing(e.from)) void this.refreshItems()
        break
      }
      case 'block-scored': {
        const e = data as BlockScoredEvent
        if (e.by === this.me?.id) return // 내 점수는 응답으로 이미 반영했다
        this.scene.playGoal(e.at, e.color)
        if (this.me?.glowing.length) void this.refreshItems()
        const player = this.store.players.get(e.by)
        if (player) {
          this.store.players.set(e.by, { ...player, score: e.score })
          this.scene.syncPlayers()
        }
        break
      }
      case 'zone-event':
        if (id > this.zoneEventId) this.applyZone(data as ZoneEventState, id)
        break
      case 'zone-collected': {
        const e = data as ZoneCollectedEvent
        const zone = this.hud.zoneEvent
        if (!zone || id <= this.zoneEventId) return
        this.zoneEventId = id
        for (const c of e.collected) this.store.eventCrystals.delete(pointKey(c.x, c.y))
        this.scene.syncCrystals()
        this.updateHud({ zoneEvent: { ...zone, players: withCount(zone.players, e.by, e.count) } })
        return
      }
    }
    this.updateHud({})
  }

  /** 연결할 때마다 지금 열린 이벤트를 받는다. 끊긴 동안 밀린 알림은 남은 시간이 맞지 않는다. */
  private async refreshZone() {
    try {
      const { event, lastEventId } = await api.zoneEvent()
      if (lastEventId >= this.zoneEventId) this.applyZone(event, lastEventId)
    } catch {
      // 다음 zone-event 에서 맞춰진다
    }
  }

  private applyZone(state: ZoneEventState | null, id: number) {
    this.zoneEventId = id
    const before = this.hud.zoneEvent
    const over = state?.phase === 'ended' || state?.phase === 'cancelled'
    this.store.eventCrystals.clear()
    for (const c of state?.crystals ?? []) this.store.eventCrystals.add(pointKey(c.x, c.y))
    const zone = state && toZoneEvent(state, performance.now())
    const takingPart = zone?.players.some((p) => p.id === this.me?.id) ?? false
    this.scene.setZone(over ? null : zone, takingPart)
    this.scene.syncCrystals()
    window.clearTimeout(this.zoneTimer)
    if (over) this.zoneTimer = window.setTimeout(() => this.updateHud({ zoneEvent: null }), RESULT_MS)
    // 단계가 넘어가거나 협동에 성공하면 에너지·횟수·결정·업적이 바뀔 수 있다
    const advanced = state?.id !== before?.id || state?.phase !== before?.phase || state?.round !== before?.round
    if (advanced && (takingPart || state?.phase === 'cancelled')) void this.refreshItems()
    this.updateHud({ zoneEvent: zone })
  }

  private isGlowing(p: Point) {
    return this.me?.glowing.some((g) => g.x === p.x && g.y === p.y) ?? false
  }

  private applyCell(c: CellChange) {
    if (this.store.setCell(c.x, c.y, c.cell)) this.scene.cellChanged(c.x, c.y)
    if (this.selected && this.selected.x === c.x && this.selected.y === c.y && cellType(c.cell) !== CellType.COLOR) {
      this.select(null)
    }
  }

  private onStreamStatus(status: 'open' | 'reconnecting' | 'closed') {
    this.updateHud({ connection: status })
    if (status === 'open') void this.refreshZone()
    if (status === 'closed') {
      // 서버가 연결을 거절했다. 서버가 다시 켜져서 플레이어가 사라졌을 수 있다.
      api
        .me()
        .then(() => window.setTimeout(() => this.stream?.open(), 1500))
        .catch((e) => this.handleError(e))
    }
  }

  // ------------------------------------------------------------ 입력

  private onDirection(direction: Direction) {
    if (!this.me) return
    this.setAiming(false)
    if (this.busy) {
      this.queued = direction // 미끄러지는 중이면 다음 입력 하나만 기억해 둔다
      return
    }
    this.busy = true
    const action = this.selected ? this.moveBlock(this.selected, direction) : this.movePlayer(direction)
    action.finally(() => {
      this.busy = false
      const next = this.queued
      this.queued = null
      if (next) this.onDirection(next)
    })
  }

  private async movePlayer(direction: Direction) {
    try {
      const result = await api.movePlayer(direction)
      for (const c of result.collected) this.store.takeCrystal(c.x, c.y)
      for (const c of result.changedCells) this.applyCell(c)
      this.setMe(result.me)
      if (result.collected.length) this.toast(`에테르 결정 +${result.collected.length}`)
      await new Promise<void>((resolve) => this.scene.animateMove(result.me.id, result.from, result.to, resolve))
      this.scene.syncCrystals()
      this.scene.syncPlayers()
      if (result.warp) this.scene.teleport(result.me.id, result.to, result.warp)
      void this.ensureChunksAround(result.me)
    } catch (e) {
      this.handleError(e)
    }
  }

  private async moveBlock(block: Point, direction: Direction) {
    try {
      const cell = this.store.getCell(block.x, block.y)
      const before = this.me?.score ?? 0
      const result = await api.moveBlock(block.x, block.y, direction, this.scene.aspect)
      for (const c of result.changedCells) this.applyCell(c)
      this.setMe(result.me)
      if (result.scored) {
        this.select(null)
        if (cell !== undefined) this.scene.playGoal(result.to, cellValue(cell))
        this.scene.syncPlayers()
        const next = atomOf(result.me.element).next
        const filled = next !== null && before < next && result.me.score >= next
        this.toast(filled ? '핵융합에 필요한 점수를 다 모았다' : `점수 +${result.scored}`)
        return
      }
      const moved = result.from.x !== result.to.x || result.from.y !== result.to.y
      this.select(moved ? result.to : block)
    } catch (e) {
      this.handleError(e)
    }
  }

  private onTap(sx: number, sy: number) {
    const cell = this.scene.screenToCell(sx, sy)
    if (this.aiming) {
      void this.spend('xray', cell)
      return
    }
    const value = this.store.getCell(cell.x, cell.y)
    if (value !== undefined && cellType(value) === CellType.COLOR) {
      const same = this.selected && this.selected.x === cell.x && this.selected.y === cell.y
      this.select(same ? null : cell)
    } else {
      this.select(null)
    }
  }

  private select(p: Point | null) {
    this.selected = p
    this.scene.setSelection(p)
    this.updateHud({ selectedBlock: p })
  }

  // ------------------------------------------------------------ 기타

  private handleError(e: unknown) {
    if (e instanceof ApiError) {
      if (e.status === 401) {
        this.onSessionLost()
        return
      }
      if (e.code === 'PLAYER_OFFLINE') this.stream?.open()
      this.toast(e.message)
      return
    }
    this.toast('서버에 연결할 수 없습니다.')
  }

  private toast(message: string) {
    window.clearTimeout(this.messageTimer)
    this.updateHud({ message })
    this.messageTimer = window.setTimeout(() => this.updateHud({ message: null }), 2200)
  }

  private toInfo(me: MyPlayer): PlayerInfo {
    return { id: me.id, name: me.name, colorIndex: me.colorIndex, score: me.score, element: me.element, electrons: me.electrons, look: me.look, x: me.x, y: me.y }
  }

  private updateHud(patch: Partial<HudState>) {
    this.hud = {
      ...this.hud,
      ...patch,
      me: patch.me ?? this.me ?? this.hud.me,
      nearbyPlayers: this.store ? Math.max(0, this.store.players.size - 1) : 0,
    }
    this.onHud(this.hud)
  }
}
