import { api } from '../api/client'
import { GameStream } from '../api/stream'
import type { Point, WorldInfo, ZoneCollectedEvent, ZoneEventState } from '../api/types'
import { ChunkStore, chunkKey, pointKey } from './ChunkStore'
import type { Application } from 'pixi.js'
import { GameScene, openApp } from './GameScene'
import { Wander } from './wander'
import { applyWorldEvent } from './worldEvents'
import { toZoneEvent } from './zoneEvent'

/** 플레이어가 어디 있는지, 연결이 끊기지 않았는지 살피는 간격 */
const CHECK_MS = 10000
/** 맵을 통째로 다시 받기 전에 화면이 어두워지는 시간. SpectatorView 의 transition 에 쓴다 */
export const FADE_MS = 500

/**
 * 로그인하기 전에 맵에서 벌어지는 일을 실시간으로 보여 준다.
 * 카메라는 누구도 따라가지 않고 맵을 천천히 떠돌되, 플레이어가 있으면 그 근처를 돈다.
 */
export class Spectator {
  private world: WorldInfo | null = null
  private store!: ChunkStore
  private scene: GameScene | null = null
  /** 맵 정보를 기다리는 동안 미리 여는 화면. 장면이 넘겨받으면 null */
  private app: Promise<Application> | null = null
  private sceneOpened = () => {}
  private readonly opened = new Promise<void>((resolve) => (this.sceneOpened = resolve))
  /** 맵을 처음 받는 동안 온 이벤트. 맵을 다 받은 다음 차례로 반영한다. 다 받았으면 null */
  private waiting: [type: string, id: number, data: unknown][] | null = null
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
  private stopped = false
  private focus: Point = { x: 0.5, y: 0.5 }
  /** 맵을 다시 받을 때마다 늘어난다. 이전에 보낸 요청이 늦게 와도 섞이지 않게 한다. */
  private visit = 0
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    private readonly host: HTMLElement,
    private readonly onVisible: (visible: boolean) => void,
  ) {}

  start() {
    this.app = openApp(this.host)
    this.app.catch(() => {}) // openScene 에서 처리한다
    void this.check()
  }

  stop() {
    this.stopped = true
    window.clearTimeout(this.timer)
    this.disconnect()
    // 장면을 만들기 전이면 미리 열던 화면만 닫는다
    if (!this.world) this.app?.then((app) => app.destroy(true)).catch(() => {})
    this.scene?.destroy()
    this.scene = null
  }

  /** 카메라가 비추는 점이 놓일 화면 위치(0~1) */
  setFocus(focus: Point) {
    this.focus = focus
    this.scene?.setFocus(focus)
  }

  private async check() {
    window.clearTimeout(this.timer)
    try {
      if (!document.hidden) {
        // 처음 화면을 여는 중이면 그 연결을 기다린다
        const connected = this.stream || this.next || (this.world && !this.scene)
        const [{ player }, world] = await Promise.all([api.featured(), connected ? null : api.world()])
        this.crowd = player
        if (!this.stopped && world) await this.enter(world)
      }
    } catch {
      // 배경일 뿐이라 알리지 않고 다음에 다시 해 본다
    }
    if (!this.stopped) this.timer = window.setTimeout(() => void this.check(), CHECK_MS)
  }

  /** 맵을 처음부터 받는다. 떠돌던 자리가 있으면 거기서 이어 간다. */
  private async enter(world: WorldInfo) {
    const visit = ++this.visit
    const { scene } = this
    if (scene) {
      this.onVisible(false)
      await new Promise((resolve) => window.setTimeout(resolve, FADE_MS))
      if (this.stopped || visit !== this.visit) return
      for (const { cx, cy } of [...this.store.chunks.values()]) scene.removeChunkView(cx, cy)
      this.store.clear()
      this.store.eventCrystals.clear()
      scene.setZone(null, false)
      scene.syncPlayers()
    } else {
      this.store = new ChunkStore(world.chunkSize)
    }
    this.world = world
    this.loading.clear()
    this.zoneEventId = 0
    this.waiting = []

    const [width, height] = [world.widthChunks * world.chunkSize, world.heightChunks * world.chunkSize]
    const from = this.wander?.at ?? this.crowd ?? { x: width / 2, y: height / 2 }
    const wander = new Wander(from, width, height, () => this.crowd)
    this.wander = wander
    this.subscribe() // 화면이 열리는 동안 맵과 이벤트를 함께 받는다
    if (!scene && !(await this.openScene())) return
    this.scene!.setViewRadius(world.viewRadius)
    this.scene!.spectate((ms) => {
      if (this.still) return wander.at
      const at = wander.step(ms)
      if (this.stream && this.chunk !== chunkKey(...this.store.chunkOf(at.x, at.y))) {
        this.subscribe()
      }
      return at
    })
  }

  /** @return 화면을 열었으면 true */
  private async openScene(): Promise<boolean> {
    const scene = new GameScene(this.store)
    try {
      await scene.init(this.host, this.app!)
    } catch {
      this.stop() // WebGL 을 못 쓰는 기기다. 배경 없이 둔다
      return false
    }
    this.app = null
    if (this.stopped) {
      scene.destroy()
      return false
    }
    this.scene = scene
    scene.setFocus(this.focus)
    this.sceneOpened()
    return true
  }

  /**
   * 카메라가 있는 청크 주변의 이벤트를 받는다. 새 연결이 열릴 때(hello)까지 이전 연결을 남겨 둬서,
   * 청크를 옮기는 사이의 변화를 놓치지 않는다. 맵도 hello 다음에 받아야 빠지는 변화가 없다.
   */
  private subscribe() {
    const [cx, cy] = this.store.chunkOf(this.wander!.at.x, this.wander!.at.y)
    this.chunk = chunkKey(cx, cy)
    this.next?.close()
    const stream = new GameStream(
      `/api/stream/watch?cx=${cx}&cy=${cy}`,
      (type, id, data) => {
        if (stream === this.next) {
          this.stream?.close()
          this.stream = stream
          this.next = null
        }
        if (stream === this.stream) this.onEvent(type, id, data)
      },
      (status) => {
        // 서버가 거절했다. 다시 켜지는 중일 수 있어 다음 확인 때 처음부터 연결한다
        if (status === 'closed' && (stream === this.stream || stream === this.next)) this.disconnect()
      },
    )
    this.next = stream
    stream.open()
  }

  private disconnect() {
    this.stream?.close()
    this.next?.close()
    this.stream = this.next = null
  }

  private onEvent(type: string, id: number, data: unknown) {
    if (type === 'hello') {
      void this.reveal()
      return
    }
    if (this.waiting) {
      this.waiting.push([type, id, data])
      return
    }
    const { scene } = this
    if (!scene) return
    switch (type) {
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

  private async reveal() {
    const { visit } = this
    await Promise.all([this.loadChunks(), this.loadZone()])
    if (this.stopped || visit !== this.visit) return
    const waiting = this.waiting ?? []
    this.waiting = null
    for (const event of waiting) this.onEvent(...event)
    this.onVisible(true)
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
      this.scene?.removeChunkView(cx, cy)
    }
    for (const p of [...store.players.values()]) {
      if (far(...store.chunkOf(p.x, p.y))) store.players.delete(p.id)
    }
    const loads: Promise<void>[] = []
    for (let cy = Math.max(0, my - 1); cy <= Math.min(world.heightChunks - 1, my + 1); cy++) {
      for (let cx = Math.max(0, mx - 1); cx <= Math.min(world.widthChunks - 1, mx + 1); cx++) {
        const key = chunkKey(cx, cy)
        if (store.hasChunk(cx, cy) || this.loading.has(key)) continue
        this.loading.add(key)
        loads.push(
          api
            .chunk(cx, cy)
            .then(async (data) => {
              await this.opened
              if (this.stopped || visit !== this.visit) return
              store.putChunk(data)
              this.scene?.renderChunkAndNeighbors(cx, cy)
            })
            .finally(() => visit === this.visit && this.loading.delete(key)),
        )
      }
    }
    await Promise.allSettled(loads)
    if (this.stopped || visit !== this.visit) return
    this.scene?.syncCrystals()
    this.scene?.syncPlayers()
  }

  private async loadZone() {
    const { visit } = this
    try {
      const { event, lastEventId } = await api.zoneEvent()
      await this.opened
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
