import { describe, expect, it } from 'vitest'
import type { Direction, Point } from '../api/types'
import { CellType, cellType, makeCell } from '../game/cell'
import { ChunkStore, pointKey } from '../game/ChunkStore'
import { slidePlayer, STEP } from '../game/slide'
import { canReachGoal } from './blockPath'
import { CHUNK_SIZE, parseMap, TUTORIAL_MAP } from './map'
import { DARK_ENERGY_PRICE, FUSION_COST } from './shop'

const DIRECTIONS = Object.keys(STEP) as Direction[]
const map = parseMap(TUTORIAL_MAP)
const find = (pattern: RegExp): Point[] =>
  TUTORIAL_MAP.flatMap((row, y) => [...row].flatMap((s, x) => (pattern.test(s) ? [{ x, y }] : [])))
const cracked = find(/[1-9]/)

function load(open: Point[]) {
  const store = new ChunkStore(CHUNK_SIZE)
  for (const chunk of map.chunks) store.putChunk(chunk)
  for (const p of open) store.setCell(p.x, p.y, makeCell(CellType.EMPTY, 0))
  return store
}

/** 멈출 수 있는 칸, 지나가는 칸, 부딪히는 칸을 모두 찾는다 */
function explore(store: ChunkStore, start: Point) {
  const [stops, passed, hits] = [new Set([pointKey(start.x, start.y)]), new Set<string>(), new Set<string>()]
  const queue = [start]
  while (queue.length) {
    const at = queue.shift()!
    for (const d of DIRECTIONS) {
      const r = slidePlayer(store, at, d)
      if (!r.passed.length) continue
      r.passed.forEach((p) => passed.add(pointKey(p.x, p.y)))
      hits.add(pointKey(r.hit.x, r.hit.y))
      const key = pointKey(r.to.x, r.to.y)
      if (stops.has(key)) continue
      stops.add(key)
      queue.push(r.to)
    }
  }
  return { stops: [...stops].map((k) => ({ x: +k.split(',')[0], y: +k.split(',')[1] })), passed, hits }
}

const crystalsIn = (passed: Set<string>) => find(/\*/).filter((c) => passed.has(pointKey(c.x, c.y))).length

describe('튜토리얼 맵', () => {
  it('줄 길이가 모두 같고 시작 칸이 하나다', () => {
    expect(new Set(TUTORIAL_MAP.map((r) => r.length)).size).toBe(1)
    expect(find(/S/)).toHaveLength(1)
  })

  it('금 간 블록까지 가서 부술 수 있다', () => {
    const { hits } = explore(load([]), map.start)
    expect(cracked.some((c) => hits.has(pointKey(c.x, c.y)))).toBe(true)
  })

  it('색상 블록을 같은 색 칸에 넣을 수 있고, 거기까지 핵융합할 결정이 있다', () => {
    const store = load(cracked)
    const [block] = find(/[a-f]/)
    expect(canReachGoal(store, block)).toBe(true)
    expect(store.getCell(block.x, block.y)).toBe(makeCell(CellType.COLOR, 0))
    expect(crystalsIn(explore(store, map.start).passed)).toBeGreaterThanOrEqual(FUSION_COST)
  })

  it('어디에 멈춰 있든 다음 구역의 결정을 모으고 오른쪽 끝까지 갈 수 있다', () => {
    const open = [...cracked, ...find(/[a-fA-F]/), ...map.gate]
    const store = load(open)
    const before = crystalsIn(explore(load([...cracked, ...find(/[a-fA-F]/)]), map.start).passed)
    for (const stop of explore(store, map.start).stops) {
      const { passed } = explore(store, stop)
      expect(crystalsIn(passed) - before, pointKey(stop.x, stop.y)).toBeGreaterThanOrEqual(DARK_ENERGY_PRICE)
    }
  })

  it('맵 오른쪽 바깥은 확장 전까지 벽이다', () => {
    expect(cellType(load([]).getCell(map.width, 5)!)).toBe(CellType.WALL)
  })
})
