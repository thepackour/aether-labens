import { expect, it } from 'vitest'
import { CellType, cellType, cellValue, makeCell, withBlock, withoutBlock } from './cell'
import { ChunkStore } from './ChunkStore'
import { DEFAULT_LOOK } from './look'
import { blockStops } from './slide'

function store(cells: [x: number, y: number, cell: number][]) {
  const s = new ChunkStore(32)
  s.putChunk({ cx: 0, cy: 0, cells: btoa('\0'.repeat(1024)), crystals: [], players: [], lastEventId: 0 })
  for (const [x, y, cell] of cells) s.setCell(x, y, cell)
  return s
}

const wall = makeCell(CellType.WALL, 0)

it('벽·재화·플레이어 앞에서 멈추고 다른 색 칸은 지나간다', () => {
  const s = store([[10, 10, makeCell(CellType.COLOR, 1)], [15, 10, wall], [10, 4, makeCell(CellType.GOAL, 2)], [10, 2, wall]])
  s.crystals.add('6,10')
  s.players.set('p', { id: 'p', name: '', colorIndex: 0, score: 0, element: 1, electrons: 0, look: DEFAULT_LOOK, x: 10, y: 11 })
  expect(blockStops(s, { x: 10, y: 10 })).toEqual([
    { at: { x: 10, y: 3 }, scores: false },
    // 아래는 플레이어가 막아서 움직이지 않는다
    { at: { x: 7, y: 10 }, scores: false },
    { at: { x: 14, y: 10 }, scores: false },
  ])
})

it('같은 색 칸에는 들어간다', () => {
  const s = store([[10, 10, makeCell(CellType.COLOR, 1)], [13, 10, makeCell(CellType.GOAL, 1)]])
  expect(blockStops(s, { x: 10, y: 10 })).toContainEqual({ at: { x: 13, y: 10 }, scores: true })
})

it('다른 색 칸 위에 멈춘 블록은 밑의 색 칸을 기억한다', () => {
  const goal = makeCell(CellType.GOAL, 5)
  const on = withBlock(goal, 1)
  expect([cellType(on), cellValue(on), withoutBlock(on)]).toEqual([CellType.COLOR, 1, goal])
  expect(withoutBlock(withBlock(0, 1))).toBe(0)
})
