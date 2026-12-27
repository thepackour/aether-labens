import type { ChunkData, Point } from '../api/types'
import { CellType, makeCell } from '../game/cell'

/**
 * 튜토리얼 맵(임시). 왼쪽 절반이 첫 구역, 오른쪽 절반이 핵융합한 뒤에 열리는 구역이다.
 *
 *   # 벽   . 빈칸   S 시작   * 에테르 결정   1~9 금 간 블록(숫자 = 내구도)
 *   a~f 색상 블록   A~F 같은 색 칸   | 핵융합하면 열리는 벽
 *
 * 맵을 확장하면 맨 오른쪽 열의 벽이 사라지고, 그 너머는 벽이 없는 공간이 된다.
 */
export const TUTORIAL_MAP: readonly string[] = [
  '################################',
  '#S#########***.#..****...****..#',
  '#.#########*##.#.......#.......#',
  '#.#########*##.#..#............#',
  '#.#########*##.#............#..#',
  '#.#########*##3#.*............*#',
  '#.*********.##*#.*....#.......*#',
  '##############*#.*............*#',
  '#.............*#.*.......#....*#',
  '#.............*#...............#',
  '#.............*#...#...........#',
  '#..............#...........#...#',
  '#..A......a....#...............#',
  '#..............|......#........#',
  '#..............|...****..****..#',
  '################################',
]

export const CHUNK_SIZE = 32
/** 확장한 뒤 이만큼 더 미끄러지면 튜토리얼이 끝난다 */
export const EXIT_CELLS = 14

export interface TutorialMap {
  width: number
  start: Point
  /** 핵융합하면 열리는 칸 */
  gate: Point[]
  chunks: ChunkData[]
}

const COLORS = 'abcdef'

function cellOf(symbol: string, x: number, y: number): number {
  if (symbol === '#' || symbol === '|') return makeCell(CellType.WALL, (x * 7 + y * 3) % 4)
  if (/[1-9]/.test(symbol)) return makeCell(CellType.CRACKED, Number(symbol))
  const color = COLORS.indexOf(symbol.toLowerCase())
  if (color >= 0) return makeCell(symbol === COLORS[color] ? CellType.COLOR : CellType.GOAL, color)
  return makeCell(CellType.EMPTY, 0)
}

export function parseMap(rows: readonly string[]): TutorialMap {
  const width = rows[0].length
  const find = (symbol: string): Point[] =>
    rows.flatMap((row, y) => [...row].flatMap((s, x) => (s === symbol ? [{ x, y }] : [])))
  const crystals = find('*')
  const chunks: ChunkData[] = []
  for (let cy = 0; cy * CHUNK_SIZE < rows.length; cy++) {
    // 확장하면 열릴 오른쪽 공간까지 미리 벽으로 채워 둔다
    for (let cx = 0; cx * CHUNK_SIZE <= width + EXIT_CELLS; cx++) {
      let binary = ''
      for (let i = 0; i < CHUNK_SIZE * CHUNK_SIZE; i++) {
        const x = cx * CHUNK_SIZE + (i % CHUNK_SIZE)
        const y = cy * CHUNK_SIZE + Math.floor(i / CHUNK_SIZE)
        binary += String.fromCharCode(cellOf(rows[y]?.[x] ?? '#', x, y))
      }
      chunks.push({
        cx,
        cy,
        cells: btoa(binary),
        crystals: crystals.filter((c) => Math.floor(c.x / CHUNK_SIZE) === cx && Math.floor(c.y / CHUNK_SIZE) === cy),
        players: [],
        lastEventId: 0,
      })
    }
  }
  return { width, start: find('S')[0], gate: find('|'), chunks }
}
