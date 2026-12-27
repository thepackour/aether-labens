import type { Direction, Point } from '../api/types'
import { CellType, cellType, cellValue, isSolid } from './cell'
import type { ChunkStore } from './ChunkStore'

export interface BlockStop {
  at: Point
  /** 같은 색 칸에 들어가는지 */
  scores: boolean
}

export const STEP: Record<Direction, readonly [dx: number, dy: number]> = {
  UP: [0, -1],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  RIGHT: [1, 0],
}

/** 플레이어가 미끄러진 결과. 서버 없이 움직이는 튜토리얼에서 쓴다. 규칙은 백엔드 movement.Slide 와 같아야 한다. */
export function slidePlayer(store: ChunkStore, from: Point, direction: Direction): { to: Point; passed: Point[]; hit: Point } {
  const [dx, dy] = STEP[direction]
  const passed: Point[] = []
  let to = from
  for (;;) {
    const next = { x: to.x + dx, y: to.y + dy }
    const cell = store.getCell(next.x, next.y)
    if (cell === undefined || isSolid(cell)) return { to, passed, hit: next }
    to = next
    passed.push(to)
  }
}

/** 색상 블록을 한 방향으로 밀었을 때 멈출 자리. 규칙은 백엔드 movement.SlideBlock 과 같아야 한다. */
export function slideBlock(store: ChunkStore, block: Point, direction: Direction): BlockStop {
  const color = cellValue(store.getCell(block.x, block.y) ?? 0)
  const [dx, dy] = STEP[direction]
  const occupied = (x: number, y: number) => [...store.players.values()].some((p) => p.x === x && p.y === y)
  let { x, y } = block
  for (;;) {
    const [nx, ny] = [x + dx, y + dy]
    const cell = store.getCell(nx, ny)
    if (cell === undefined || isSolid(cell) || occupied(nx, ny) || store.hasCrystal(nx, ny)) break
    if (cellType(cell) === CellType.GOAL) {
      if (cellValue(cell) === color) return { at: { x: nx, y: ny }, scores: true }
      break
    }
    ;[x, y] = [nx, ny]
  }
  return { at: { x, y }, scores: false }
}

/** 색상 블록을 상하좌우로 밀었을 때 멈출 자리(움직이지 않는 방향은 뺀다). 열화상 표시에 쓴다. */
export function blockStops(store: ChunkStore, block: Point): BlockStop[] {
  return (Object.keys(STEP) as Direction[])
    .map((d) => slideBlock(store, block, d))
    .filter(({ at }) => at.x !== block.x || at.y !== block.y)
}
