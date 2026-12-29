import { describe, expect, it } from 'vitest'
import { ChunkStore, playersAround } from './ChunkStore'
import { DEFAULT_LOOK } from './look'
import { CellType, cellType, cellValue, makeCell } from './cell'

function chunkData(cx: number, cy: number, fill: (i: number) => number, lastEventId = 0) {
  const bytes = new Uint8Array(32 * 32)
  for (let i = 0; i < bytes.length; i++) bytes[i] = fill(i)
  let binary = ''
  bytes.forEach((b) => (binary += String.fromCharCode(b)))
  return { cx, cy, cells: btoa(binary), crystals: [{ x: cx * 32 + 3, y: cy * 32 + 4 }], players: [], lastEventId }
}

function addPlayer(store: ChunkStore, id: string, x: number, bot = false) {
  store.players.set(id, { id, bot, name: id, colorIndex: 0, score: 0, element: 1, electrons: 0, look: DEFAULT_LOOK, x, y: 0 })
}

describe('cell', () => {
  it('상위 4비트는 종류, 하위 4비트는 값', () => {
    const cell = makeCell(CellType.CRACKED, 5)
    expect(cell).toBe(0x25)
    expect(cellType(cell)).toBe(CellType.CRACKED)
    expect(cellValue(cell)).toBe(5)
  })
})

describe('ChunkStore', () => {
  it('월드 좌표로 칸을 읽고 쓴다 (인덱스 = y * 32 + x)', () => {
    const store = new ChunkStore(32)
    store.putChunk(chunkData(1, 0, (i) => (i === 2 * 32 + 5 ? makeCell(CellType.WALL, 0) : 0)))

    expect(store.getCell(32 + 5, 2)).toBe(0x10)
    expect(store.getCell(32 + 6, 2)).toBe(0)
    expect(store.getCell(0, 0)).toBeUndefined()

    store.setCell(32 + 6, 2, makeCell(CellType.COLOR, 2))
    expect(cellType(store.getCell(32 + 6, 2)!)).toBe(CellType.COLOR)
  })

  it('스냅샷보다 오래된 이벤트는 무시 대상', () => {
    const store = new ChunkStore(32)
    store.putChunk(chunkData(0, 0, () => 0, 10))

    expect(store.isStale({ x: 1, y: 1 }, 10)).toBe(true)
    expect(store.isStale({ x: 1, y: 1 }, 11)).toBe(false)
    expect(store.isStale({ x: 40, y: 1 }, 99)).toBe(true) // 안 받은 청크
  })

  it('청크를 다시 받으면 그 청크의 재화를 스냅샷대로 맞춘다', () => {
    const store = new ChunkStore(32)
    store.putChunk(chunkData(0, 0, () => 0))
    store.crystals.add('10,10')
    store.putChunk(chunkData(0, 0, () => 0))

    expect(store.hasCrystal(10, 10)).toBe(false)
    expect(store.hasCrystal(3, 4)).toBe(true)
  })

  it('새로 놓인 재화는 받아 둔 청크에만, 스냅샷 뒤의 것만 더한다', () => {
    const store = new ChunkStore(32)
    store.putChunk(chunkData(0, 0, () => 0, 10))
    store.addCrystal({ x: 1, y: 1 }, 11)
    store.addCrystal({ x: 2, y: 2 }, 10)
    store.addCrystal({ x: 40, y: 1 }, 11)

    expect(store.hasCrystal(1, 1)).toBe(true)
    expect(store.hasCrystal(2, 2)).toBe(false)
    expect(store.hasCrystal(40, 1)).toBe(false)
  })

  it('주변 인원에서 나만 빼고 AI 는 센다', () => {
    const store = new ChunkStore(32)
    store.putChunk(chunkData(0, 0, () => 0))
    addPlayer(store, 'me', 1)
    addPlayer(store, 'other', 2)
    addPlayer(store, 'ai', 3, true)
    addPlayer(store, 'far', 40) // 받아 두지 않은 청크
    expect(playersAround(store, 'me')).toBe(2)
  })

  it('받아 두지 않은 청크의 플레이어는 나를 빼고 지운다', () => {
    const store = new ChunkStore(32)
    store.putChunk(chunkData(0, 0, () => 0))
    addPlayer(store, 'me', 70)
    addPlayer(store, 'near', 5)
    addPlayer(store, 'gone', 40)
    store.dropPlayersOutside('me')
    expect([...store.players.keys()]).toEqual(['me', 'near'])
  })
})
