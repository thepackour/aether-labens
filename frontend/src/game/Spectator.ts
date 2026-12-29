import { api, earlySpectate } from '../api/client'
import { GameStream } from '../api/stream'
import type { Point, WorldInfo, ZoneCollectedEvent, ZoneEventState } from '../api/types'
import { ChunkStore, chunkKey, pointKey } from './ChunkStore'
import { GameScene } from './GameScene'
import { Wander } from './wander'
import { applyWorldEvent } from './worldEvents'
import { toZoneEvent } from './zoneEvent'

/** 플레이어가 어디 있는지, 연결이 끊기지 않았는지 살피는 간격 */
const CHECK_MS = 10000
/** 연결하지 못했을 때 처음 다시 해 보기까지. 실패할 때마다 두 배로 늘려 CHECK_MS 까지 */
const RETRY_MS = 1000
/** 맵을 통째로 다시 받기 전에 화면이 어두워지는 시간. SpectatorView 의 transition 에 쓴다 */
export const FADE_MS = 500

/**
 * 로그인하기 전에 맵에서 벌어지는 일을 실시간으로 보여 준다.
 * 카메라는 누구도 따라가지 않고 맵을 천천히 떠돌되, 플레이어가 있으면 그 근처를 돈다.
 */
export class Spectator {
  private world: WorldInfo | null = null
  /** 칸 수는 맵을 받을 때 정한다 */
  private readonly store = new ChunkStore(1)
  private readonly scene = new GameScene(this.store)
  /** 그래픽 코드를 받고 화면을 여는 일. 맵이 없어도 할 수 있어 맵을 받는 동안 함께 한다 */
  private opened: Promise<void> = Promise.resolve()
  private wander: Wander | null = null
  /** 가장 최근에 움직인 플레이어의 자리 */
  private crowd: Point | null = null
  private stream: GameStream | null = null
  /** 옮겨 갈 청크의 스트림. 열리면 stream 을 대신한다 */
  private next: GameStream | null = null
  /** 지금 구독하는 청크 */
  private chunk = ''
  private zoneEventId = 0
  private loading = new Set<string>()
  private timer: number | undefined
  private retry = RETRY_MS
  private stopped = false
  /** 맵을 다시 받을 때마다 늘어난다. 이전에 보낸 요청이 늦게 와도 섞이지 않게 한다. */
  private visit = 0
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    private readonly host: HTMLElement,
    private readonly onVisible: (visible: boolean) => void,
  ) {}

  /** 화면을 여는 동안 브라우저가 잠깐 멈추므로, 시작 창이 먼저 그려진 다음에 시작한다. */
  start() {
    requestAnimationFrame(() => window.setTimeout(() => this.open()))
  }

  private open() {
    if (this.stopped) return
    this.opened = this.scene.init(this.host)
    this.opened.catch(() => this.stop()) // WebGL 을 못 쓰는 기기다. 배경 없이 둔다
    void this.check()
  }

  stop() {
    this.stopped = true
    window.clearTimeout(this.timer)
    this.disconnect()
    // 화면을 여는 중이면 다 열린 다음에 닫는다
    void this.opened.then(() => this.scene.destroy()).catch(() => {})
  }

  /** 카메라가 비추는 점이 놓일 화면 위치(0~1) */
  setFocus(focus: Point) {
    this.scene.setFocus(focus)
  }

  private async check() {
    window.clearTimeout(this.timer)
    let wait = CHECK_MS
    try {
      if (!document.hidden) {
        if (this.stream || this.next) this.crowd = (await api.featured()).player
        else await this.enter()
      }
      this.retry = RETRY_MS
    } catch {
      // 배경일 뿐이라 알리지 않고 다시 해 본다
      wait = this.retry
      this.retry = Math.min(CHECK_MS, this.retry * 2)
    }
    window.clearTimeout(this.timer)
    if (!this.stopped) this.timer = window.setTimeout(() => void this.check(), wait)
  }

  /** 맵을 처음부터 받아 그린다. */
  private async enter() {
    const visit = ++this.visit
    const stale = () => this.stopped || visit !== this.visit
    const data = (await earlySpectate()) ?? (await api.spectate())
    await this.opened
    if (stale()) return
    const { scene, store } = this
    if (this.world) {
      this.onVisible(false)
      await new Promise((resolve) => window.setTimeout(resolve, FADE_MS))
      if (stale()) return
      for (const { cx, cy } of [...store.chunks.values()]) scene.removeChunkView(cx, cy)
      store.clear()
    }
    const { world, at } = data
    this.world = world
    this.crowd = data.player
    this.loading.clear()
    store.chunkSize = world.chunkSize

    const wander = new Wander(at, world.widthChunks * world.chunkSize, world.heightChunks * world.chunkSize, () => this.crowd)
    this.wander = wander
    scene.setViewRadius(world.viewRadius)
    scene.spectate((ms) => {
      if (this.still) return wander.at
      const at = wander.step(ms)
      if (this.stream && this.chunk !== chunkKey(...store.chunkOf(at.x, at.y))) this.subscribe()
      return at
    })

    for (const chunk of data.chunks) store.putChunk(chunk)
    for (const { cx, cy } of data.chunks) scene.renderChunk(cx, cy)
    this.zoneEventId = 0
    this.showZone(data.event, data.lastEventId)
    scene.syncPlayers()
    this.subscribe(data.lastEventId)
    this.onVisible(true)
  }

  /**
   * 카메라가 있는 청크 주변의 이벤트를 받는다. 맵을 막 받았으면 그 시점(resume)부터 이어 받는다.
   * 청크를 옮길 때는 새 연결이 열릴 때(hello)까지 이전 연결을 남겨 둬서, 옮기는 사이의 변화를 놓치지 않는다.
   */
  private subscribe(resume?: number) {
    const [cx, cy] = this.store.chunkOf(this.wander!.at.x, this.wander!.at.y)
    this.chunk = chunkKey(cx, cy)
    this.next?.close()
    const stream = new GameStream(
      `/api/stream/watch?cx=${cx}&cy=${cy}${resume === undefined ? '' : `&lastEventId=${resume}`}`,
      (type, id, data) => {
        if (stream === this.next) {
          this.stream?.close()
          this.stream = stream
          this.next = null
        }
        if (stream === this.stream) this.onEvent(type, id, data)
      },
      (status) => {
        // 서버가 거절했다. 다시 켜지는 중일 수 있어 조금 뒤에 처음부터 연결한다
        if (status !== 'closed' || (stream !== this.stream && stream !== this.next)) return
        this.disconnect()
        window.clearTimeout(this.timer)
        this.timer = window.setTimeout(() => void this.check(), RETRY_MS)
      },
    )
    if (resume === undefined) this.next = stream
    else this.stream = stream
    stream.open()
  }

  private disconnect() {
    this.stream?.close()
    this.next?.close()
    this.stream = this.next = null
  }

  private onEvent(type: string, id: number, data: unknown) {
    const { scene } = this
    switch (type) {
      case 'hello':
        void this.loadChunks()
        return
      case 'resync':
      case 'world-expanded':
        // 받아 둔 맵이 낡았다
        this.disconnect()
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
  }

  /** 카메라 주변 3x3 청크를 받아 두고, 멀어진 청크와 플레이어는 버린다. */
  private async loadChunks() {
    const { world, store, visit } = this
    if (!world) return
    const [mx, my] = store.chunkOf(this.wander!.at.x, this.wander!.at.y)
    const far = (cx: number, cy: number) => Math.abs(cx - mx) > 1 || Math.abs(cy - my) > 1
    // 이벤트가 오지 않는 청크는 낡아 가므로 다시 다가갈 때 새로 받는다
    for (const { cx, cy } of [...store.chunks.values()]) {
      if (!far(cx, cy)) continue
      store.removeChunk(cx, cy)
      this.scene.removeChunkView(cx, cy)
    }
    store.dropPlayersOutside()
    const loads: Promise<void>[] = []
    for (let cy = Math.max(0, my - 1); cy <= Math.min(world.heightChunks - 1, my + 1); cy++) {
      for (let cx = Math.max(0, mx - 1); cx <= Math.min(world.widthChunks - 1, mx + 1); cx++) {
        const key = chunkKey(cx, cy)
        if (store.hasChunk(cx, cy) || this.loading.has(key)) continue
        this.loading.add(key)
        loads.push(
          api
            .chunk(cx, cy)
            .then((data) => {
              if (this.stopped || visit !== this.visit) return
              store.putChunk(data)
              this.scene.renderChunkAndNeighbors(cx, cy)
            })
            .finally(() => visit === this.visit && this.loading.delete(key)),
        )
      }
    }
    await Promise.allSettled(loads)
    if (this.stopped || visit !== this.visit) return
    this.scene.syncCrystals()
    this.scene.syncPlayers()
  }

  private showZone(state: ZoneEventState | null, id: number) {
    if (id < this.zoneEventId) return
    this.zoneEventId = id
    const over = !state || state.phase === 'ended' || state.phase === 'cancelled'
    this.store.eventCrystals.clear()
    for (const c of state?.crystals ?? []) this.store.eventCrystals.add(pointKey(c.x, c.y))
    this.scene.setZone(over ? null : toZoneEvent(state, performance.now()), true)
    this.scene.syncCrystals()
  }
}
