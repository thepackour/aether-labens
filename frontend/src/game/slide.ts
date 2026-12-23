import type { Point } from '../api/types'
import { CellType, cellType, cellValue, isSolid } from './cell'
import type { ChunkStore } from './ChunkStore'

export interface BlockStop {
  at: Point
  /** 같은 색 칸에 들어가는지 */
  scores: boolean
}

const DIRECTIONS = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const

/**
 * 색상 블록을 상하좌우로 밀었을 때 멈출 자리(움직이지 않는 방향은 뺀다). 열화상 표시에만 쓴다.
 * 규칙은 백엔드 movement.SlideBlock 과 같아야 한다.
 */
export function blockStops(store: ChunkStore, block: Point): BlockStop[] {
  const color = cellValue(store.getCell(block.x, block.y) ?? 0)
  const players = new Set([...store.players.values()].map((p) => `${p.x},${p.y}`))
  const stops: BlockStop[] = []
  for (const [dx, dy] of DIRECTIONS) {
    let { x, y } = block
    let scores = false
    for (;;) {
      const [nx, ny] = [x + dx, y + dy]
      const cell = store.getCell(nx, ny)
      if (cell === undefined || isSolid(cell)) break
      if (players.has(`${nx},${ny}`) || store.crystals.has(`${nx},${ny}`)) break
      if (cellType(cell) === CellType.GOAL) {
        if (cellValue(cell) === color) {
          ;[x, y] = [nx, ny]
          scores = true
        }
        break
      }
      ;[x, y] = [nx, ny]
    }
    if (x !== block.x || y !== block.y) stops.push({ at: { x, y }, scores })
  }
  return stops
}
