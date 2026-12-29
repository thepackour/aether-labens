import type { ChunkData, PlayerInfo, Point } from '../api/types'
import { decodeBase64 } from './cell'

export const chunkKey = (cx: number, cy: number) => `${cx},${cy}`
export const pointKey = (x: number, y: number) => `${x},${y}`

/** 받아 둔 청크에 있는, 나를 뺀 플레이어 수. AI 도 센다. */
export function playersAround(store: ChunkStore, myId: string | undefined): number {
  return [...store.players.values()].filter((p) => p.id !== myId && store.hasChunk(...store.chunkOf(p.x, p.y))).length
}

interface StoredChunk {
  cx: number
  cy: number
  cells: Uint8Array
  /** 이 스냅샷에 이미 반영된 마지막 이벤트 ID. 그 이하 이벤트는 무시한다. */
  lastEventId: number
}

/**
 * 클라이언트가 들고 있는 맵 조각(내 주변 청크)과 재화·플레이어 위치.
 * 화면과 상관없는 순수 데이터라 테스트하기 쉽다.
 */
export class ChunkStore {
  readonly chunks = new Map<string, StoredChunk>()
  readonly crystals = new Set<string>()
  /** 구역 이벤트 동안만 있는 결정. 청크와 따로 받으므로 청크를 다시 받아도 그대로 둔다. */
  readonly eventCrystals = new Set<string>()
  readonly players = new Map<string, PlayerInfo>()

  constructor(readonly chunkSize: number) {}

  clear() {
    this.chunks.clear()
    this.crystals.clear()
    this.players.clear()
  }

  chunkOf(x: number, y: number): [number, number] {
    return [Math.floor(x / this.chunkSize), Math.floor(y / this.chunkSize)]
  }

  hasChunk(cx: number, cy: number) {
    return this.chunks.has(chunkKey(cx, cy))
  }

  putChunk(data: ChunkData) {
    const size = this.chunkSize
    this.chunks.set(chunkKey(data.cx, data.cy), {
      cx: data.cx,
      cy: data.cy,
      cells: decodeBase64(data.cells),
      lastEventId: data.lastEventId,
    })
    // 이 청크 안의 재화는 스냅샷 기준으로 다시 맞춘다
    for (const key of [...this.crystals]) {
      const [x, y] = key.split(',').map(Number)
      if (Math.floor(x / size) === data.cx && Math.floor(y / size) === data.cy) this.crystals.delete(key)
    }
    for (const c of data.crystals) this.crystals.add(pointKey(c.x, c.y))
    for (const p of data.players) this.players.set(p.id, p)
  }

  removeChunk(cx: number, cy: number) {
    this.chunks.delete(chunkKey(cx, cy))
  }

  /**
   * 받아 두지 않은 청크에 있는 플레이어를 지운다. 거기서 움직이거나 나가도 알림이 오지 않아 믿을 수 없는 자리다.
   * 아직 있으면 청크를 받을 때 함께 온다.
   */
  dropPlayersOutside(myId?: string) {
    for (const p of [...this.players.values()]) {
      if (p.id !== myId && !this.hasChunk(...this.chunkOf(p.x, p.y))) this.players.delete(p.id)
    }
  }

  /** 아직 받지 않은 칸이면 undefined. */
  getCell(x: number, y: number): number | undefined {
    const [cx, cy] = this.chunkOf(x, y)
    const chunk = this.chunks.get(chunkKey(cx, cy))
    if (!chunk) return undefined
    return chunk.cells[(y - cy * this.chunkSize) * this.chunkSize + (x - cx * this.chunkSize)]
  }

  setCell(x: number, y: number, cell: number): boolean {
    const [cx, cy] = this.chunkOf(x, y)
    const chunk = this.chunks.get(chunkKey(cx, cy))
    if (!chunk) return false
    chunk.cells[(y - cy * this.chunkSize) * this.chunkSize + (x - cx * this.chunkSize)] = cell
    return true
  }

  /** 이 칸이 속한 청크 스냅샷이 이미 이 이벤트를 반영했는지. */
  isStale(p: Point, eventId: number): boolean {
    const [cx, cy] = this.chunkOf(p.x, p.y)
    const chunk = this.chunks.get(chunkKey(cx, cy))
    return !chunk || eventId <= chunk.lastEventId
  }

  hasCrystal(x: number, y: number) {
    return this.crystals.has(pointKey(x, y)) || this.eventCrystals.has(pointKey(x, y))
  }

  /** 받아 둔 청크에만 더한다. 그 밖의 재화는 청크를 받을 때 함께 온다. */
  addCrystal(p: Point, eventId: number) {
    if (!this.isStale(p, eventId)) this.crystals.add(pointKey(p.x, p.y))
  }

  takeCrystal(x: number, y: number) {
    this.crystals.delete(pointKey(x, y))
    this.eventCrystals.delete(pointKey(x, y))
  }
}
