import type { Direction, Point } from '../api/types'
import { cellValue, withBlock, withoutBlock } from '../game/cell'
import { ChunkStore, pointKey } from '../game/ChunkStore'
import { slideBlock, STEP } from '../game/slide'

/** 색상 블록을 몇 번이든 밀어 같은 색 칸에 넣을 수 있는지. 플레이어는 비킬 수 있으니 없는 것으로 본다. */
export function canReachGoal(store: ChunkStore, block: Point): boolean {
  const cell = store.getCell(block.x, block.y)!
  const players = [...store.players]
  store.players.clear()
  store.setCell(block.x, block.y, withoutBlock(cell))
  const seen = new Set([pointKey(block.x, block.y)])
  const queue = [block]
  let found = false
  while (queue.length && !found) {
    const at = queue.shift()!
    // slideBlock 은 블록이 놓인 칸에서 색을 읽는다
    const under = store.getCell(at.x, at.y)!
    store.setCell(at.x, at.y, withBlock(under, cellValue(cell)))
    const stops = (Object.keys(STEP) as Direction[]).map((d) => slideBlock(store, at, d))
    store.setCell(at.x, at.y, under)
    for (const stop of stops) {
      found ||= stop.scores
      const key = pointKey(stop.at.x, stop.at.y)
      if (seen.has(key)) continue
      seen.add(key)
      queue.push(stop.at)
    }
  }
  store.setCell(block.x, block.y, cell)
  for (const [id, p] of players) store.players.set(id, p)
  return found
}
