import { api } from '../api/client'
import { GameStream } from '../api/stream'
import type { PlayerInfo, PlayerMovedEvent, Point, WorldInfo, ZoneCollectedEvent, ZoneEventState } from '../api/types'
import { ChunkStore, pointKey } from './ChunkStore'
import { GameScene } from './GameScene'
import { applyWorldEvent } from './worldEvents'
import { toZoneEvent } from './zoneEvent'

/** 따라갈 사람을 다시 살피는 간격 */
const CHECK_MS = 5000
/** 이만큼 움직이지 않으면 다른 사람을 찾아본다 */
const IDLE_MS = 15000
/** 다른 곳으로 옮겨 가기 전에 화면이 어두워지는 시간. SpectatorView 의 transition 과 맞춘다 */
export const FADE_MS = 500

/**
 * 로그인하기 전에 다른 플레이어가 노는 모습을 실시간으로 보여 준다.
 * 서버가 고른 플레이어를 따라가고, 아무도 없으면 맵을 천천히 떠돈다.
 */
export class Spectator {
  private world: WorldInfo | null = null
  private store!: ChunkStore
  private scene: GameScene | null = null
  private stream: GameStream | null = null
  private target: string | null = null
  private movedAt = 0
  private timer: number | undefined
  private stopped = false
  private focus: Point = { x: 0.5, y: 0.5 }
  private loading = new Set<string>()
  private zoneEventId = 0
  /** 장면을 바꿀 때마다 늘어난다. 이전 장면을 위해 보낸 요청이 늦게 와도 섞이지 않게 한다. */
  private visit = 0

  constructor(
    private readonly host: HTMLElement,
    private readonly onVisible: (visible: boolean) => void,
  ) {}

  start() {
    void this.check()
  }

  stop() {
    this.stopped = true
    window.clearTimeout(this.timer)
    this.stream?.close()
    this.scene?.destroy()
    this.scene = null
  }

  /** 따라가는 플레이어가 놓일 화면 위치(0~1) */
  setFocus(focus: Point) {
    this.focus = focus
    this.scene?.setFocus(focus)
  }

  private async check() {
    window.clearTimeout(this.timer)
    try {
      const watching = this.target !== null && performance.now() - this.movedAt < IDLE_MS
      if (!document.hidden && !watching) {
        const { player } = await api.featured()
        if (this.stopped) return
        // 따라갈 사람이 없어졌으면 있던 자리에 머문다
        if (!this.world || (player && player.id !== this.target)) await this.visitPlayer(player)
      }
    } catch {
      // 배경일 뿐이라 알리지 않고 다음에 다시 해 본다
    }
    if (!this.stopped) this.timer = window.setTimeout(() => void this.check(), CHECK_MS)
  }

  private async visitPlayer(player: PlayerInfo | null) {
    const visit = ++this.visit
    const world = await api.world()
    if (this.stopped || visit !== this.visit) return
    if (this.world) {
      this.onVisible(false)
      await new Promise((resolve) => window.setTimeout(resolve, FADE_MS))
      if (this.stopped || visit !== this.visit) return
    }
    this.stream?.close()
    if (!this.scene) {
      this.store = new ChunkStore(world.chunkSize)
      const scene = new GameScene(this.store)
      try {
        await scene.init(this.host)
      } catch {
        this.stop() // WebGL 을 못 쓰는 기기다. 배경 없이 둔다
        return
      }
      if (this.stopped || visit !== this.visit) {
        scene.destroy()
        return
      }
      this.scene = scene
      scene.setFocus(this.focus)
    }
    const at = player ?? { x: (world.widthChunks * world.chunkSize) / 2, y: (world.heightChunks * world.chunkSize) / 2 }
    for (const { cx, cy } of [...this.store.chunks.values()]) this.scene.removeChunkView(cx, cy)
    this.store.clear()
    this.store.eventCrystals.clear()
    if (player) this.store.players.set(player.id, player)
    this.scene.setZone(null, false)
    this.scene.setViewRadius(world.viewRadius)
    this.scene.syncPlayers()
    this.scene.watch(player?.id ?? null, at)
    this.loading.clear()
    this.zoneEventId = 0
    this.world = world
    this.target = player?.id ?? null
    this.movedAt = performance.now()

    if (player) {
      this.stream = new GameStream(
        `/api/stream/watch?player=${encodeURIComponent(player.id)}`,
        (type, id, data) => visit === this.visit && this.onEvent(type, id, data),
        // 서버가 다시 켜지는 중일 수 있다. 다음 확인 때 처음부터 다시 연결한다
        (status) => visit === this.visit && status === 'closed' && this.lose(),
      )
      this.stream.open()
    }
    await Promise.all([this.loadChunks(at), this.loadZone()])
    if (!this.stopped && visit === this.visit) this.onVisible(true)
  }

  /** 따라갈 사람을 놓쳤다. 보던 장면은 그대로 두고 다음 확인 때 새로 고른다. */
  private lose() {
    this.stream?.close()
    this.target = null
    this.scene?.unfollow()
  }

  private onEvent(type: string, id: number, data: unknown) {
    const { scene, target } = this
    if (!scene || target === null) return
    switch (type) {
      case 'hello':
        return
      case 'resync':
      case 'world-expanded':
        // 받아 둔 맵이 낡았다. 같은 사람이라도 처음부터 다시 받는다
        this.lose()
        void this.check()
        return
      case 'zone-event':
        this.showZone(data as ZoneEventState, id)
        return
      case 'zone-collected':
        for (const c of (data as ZoneCollectedEvent).collected) this.store.eventCrystals.delete(pointKey(c.x, c.y))
        scene.syncCrystals()
        return
    }
    applyWorldEvent(this.store, scene, type, id, data)
    if (type === 'player-left' && (data as { id: string }).id === target) {
      this.lose()
      return
    }
    if (type === 'player-moved' || type === 'player-teleported') {
      const player = this.store.players.get(target)
      if (!player || (data as PlayerMovedEvent).id !== target) return
      this.movedAt = performance.now()
      void this.loadChunks(player)
    }
  }

  /** at 주변 3x3 청크를 받아 두고, 멀어진 청크와 플레이어는 버린다. */
  private async loadChunks(at: Point) {
    const { world, scene, store, visit } = this
    if (!world || !scene) return
    const [mx, my] = store.chunkOf(at.x, at.y)
    const far = (cx: number, cy: number) => Math.abs(cx - mx) > 2 || Math.abs(cy - my) > 2
    for (const { cx, cy } of [...store.chunks.values()]) {
      if (!far(cx, cy)) continue
      store.removeChunk(cx, cy)
      scene.removeChunkView(cx, cy)
    }
    for (const p of [...store.players.values()]) {
      if (far(...store.chunkOf(p.x, p.y))) store.players.delete(p.id)
    }
    const loads: Promise<void>[] = []
    for (let cy = Math.max(0, my - 1); cy <= Math.min(world.heightChunks - 1, my + 1); cy++) {
      for (let cx = Math.max(0, mx - 1); cx <= Math.min(world.widthChunks - 1, mx + 1); cx++) {
        const key = `${cx},${cy}`
        if (store.hasChunk(cx, cy) || this.loading.has(key)) continue
        this.loading.add(key)
        loads.push(
          api
            .chunk(cx, cy)
            .then((data) => {
              if (this.stopped || visit !== this.visit) return
              store.putChunk(data)
              scene.renderChunkAndNeighbors(cx, cy)
            })
            .finally(() => visit === this.visit && this.loading.delete(key)),
        )
      }
    }
    if (!loads.length) return
    await Promise.allSettled(loads)
    if (this.stopped || visit !== this.visit) return
    scene.syncCrystals()
    scene.syncPlayers()
  }

  private async loadZone() {
    const { visit } = this
    try {
      const { event, lastEventId } = await api.zoneEvent()
      if (!this.stopped && visit === this.visit) this.showZone(event, lastEventId)
    } catch {
      // 다음 zone-event 에서 맞춰진다
    }
  }

  private showZone(state: ZoneEventState | null, id: number) {
    if (id < this.zoneEventId || !this.scene) return
    this.zoneEventId = id
    const over = !state || state.phase === 'ended' || state.phase === 'cancelled'
    this.store.eventCrystals.clear()
    for (const c of state?.crystals ?? []) this.store.eventCrystals.add(pointKey(c.x, c.y))
    this.scene.setZone(over ? null : toZoneEvent(state, performance.now()), true)
    this.scene.syncCrystals()
  }
}
