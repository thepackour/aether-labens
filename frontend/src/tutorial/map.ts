import type { ChunkData, Point } from '../api/types'
import { CellType, makeCell } from '../game/cell'

/**
 * 튜토리얼 맵 (지성이 그린 그대로)
 *
 *   0 빈칸   1 벽   2 금 간 블록   3 색상 블록   4 색 칸
 *   @ 시작 위치   . 에테르 결정   # 확장하면 사라지는 벽
 *
 * 색상 블록이 오른쪽 구역의 입구를 막고 있다. 위, 왼쪽, 아래로 밀면 색 칸에 들어간다.
 */
export const TUTORIAL_MAP: readonly string[] = [
  '111111111111111111111111111111111111111',
  '111111111111111111111111111111........#',
  '11111100000001111111111111111.01.0.0..#',
  '111111000000011....111000000100000.001#',
  '111111001110011.10.111000000100....00.#',
  '10000000111.011.11.111400000100010.00.#',
  '10@00000111.111.01.0200000001100..010.#',
  '10000000111.000.00.020000003000100000.#',
  '11111111111.....11111111111000...0000.#',
  '111111111111111111111111111111111111111',
]

/** 금 간 블록을 부수는 데 필요한 충돌 횟수 */
const DURABILITY = 3
/** 색상 블록과 색 칸의 색 번호(분홍) */
const COLOR = 0

/** 맵 높이에 맞춰, 위아래로 맵 밖이 벽으로 채워지지 않게 한다 */
export const CHUNK_SIZE = TUTORIAL_MAP.length
/** 확장한 뒤 이만큼 더 미끄러지면 튜토리얼이 끝난다 */
export const EXIT_CELLS = 28

export interface TutorialMap {
  width: number
  start: Point
  /** 색상 블록의 처음 자리 */
  block: Point
  /** 맵을 확장하면 사라지는 벽 */
  east: Point[]
  chunks: ChunkData[]
  /** 맵을 확장하면 오른쪽에 붙는 빈 공간 */
  space: ChunkData[]
}

function cellOf(symbol: string, x: number, y: number): number {
  switch (symbol) {
    case '1':
    case '#':
      return makeCell(CellType.WALL, (x * 7 + y * 3) % 4)
    case '2':
      return makeCell(CellType.CRACKED, DURABILITY)
    case '3':
      return makeCell(CellType.COLOR, COLOR)
    case '4':
      return makeCell(CellType.GOAL, COLOR)
    default:
      return makeCell(CellType.EMPTY, 0)
  }
}

function makeChunk(cx: number, cellAt: (x: number, y: number) => number): ChunkData {
  const cells = Array.from({ length: CHUNK_SIZE * CHUNK_SIZE }, (_, i) =>
    String.fromCharCode(cellAt(cx * CHUNK_SIZE + (i % CHUNK_SIZE), Math.floor(i / CHUNK_SIZE))),
  )
  return { cx, cy: 0, cells: btoa(cells.join('')), crystals: [], players: [], lastEventId: 0 }
}

export function parseMap(rows: readonly string[]): TutorialMap {
  const width = rows[0].length
  const find = (symbol: string): Point[] =>
    rows.flatMap((row, y) => [...row].flatMap((s, x) => (s === symbol ? [{ x, y }] : [])))
  const crystals = find('.')
  const cellAt = (x: number, y: number) => cellOf(rows[y][x] ?? '1', x, y)
  const count = Math.ceil(width / CHUNK_SIZE)
  const chunks = Array.from({ length: count }, (_, cx) => ({
    ...makeChunk(cx, cellAt),
    crystals: crystals.filter((c) => Math.floor(c.x / CHUNK_SIZE) === cx),
  }))
  const space = Array.from({ length: Math.ceil((width + EXIT_CELLS + 1) / CHUNK_SIZE) - count }, (_, i) =>
    makeChunk(count + i, () => makeCell(CellType.EMPTY, 0)),
  )
  return { width, start: find('@')[0], block: find('3')[0], east: find('#'), chunks, space }
}
