import { describe, expect, it } from 'vitest'
import type { Direction, Point } from '../api/types'
import { CellType, cellType, makeCell } from '../game/cell'
import { ChunkStore, pointKey } from '../game/ChunkStore'
import { slidePlayer, STEP } from '../game/slide'
import { canReachGoal } from './blockPath'
import { CHUNK_SIZE, parseMap, TUTORIAL_MAP } from './map'
import { CLUSTER_YIELD, DARK_ENERGY_PRICE, FUSION_COST } from './shop'

const DIRECTIONS = Object.keys(STEP) as Direction[]
const map = parseMap(TUTORIAL_MAP)
const find = (pattern: RegExp): Point[] =>
  TUTORIAL_MAP.flatMap((row, y) => [...row].flatMap((s, x) => (pattern.test(s) ? [{ x, y }] : [])))
const cracked = find(/2/)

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

describe('튜토리얼 맵', () => {
  it('줄 길이가 모두 같고 시작 칸이 하나다', () => {
    expect(new Set(TUTORIAL_MAP.map((r) => r.length)).size).toBe(1)
    expect(find(/@/)).toHaveLength(1)
  })

  it('금 간 블록까지 가서 부술 수 있다', () => {
    const { hits } = explore(load([]), map.start)
    expect(cracked.some((c) => hits.has(pointKey(c.x, c.y)))).toBe(true)
  })

  it('첫 구역의 결정과 클러스터에서 나온 결정으로 핵융합에 필요한 입자를 모두 살 수 있다', () => {
    const { passed } = explore(load([]), map.start)
    expect(find(/\./).filter((c) => passed.has(pointKey(c.x, c.y))).length + CLUSTER_YIELD).toBeGreaterThanOrEqual(FUSION_COST)
  })

  it('색상 블록을 같은 색 칸에 넣을 수 있다', () => {
    const store = load([])
    const [block] = find(/3/)
    expect(canReachGoal(store, block)).toBe(true)
    expect(store.getCell(block.x, block.y)).toBe(makeCell(CellType.COLOR, 0))
  })

  it('색상 블록이 막고 있는 동안에는 오른쪽 구역에 들어갈 수 없다', () => {
    const { stops } = explore(load(cracked), map.start)
    expect(Math.max(...stops.map((p) => p.x))).toBeLessThan(map.block.x + 1)
  })

  it.each([[cracked.slice(0, 1)], [cracked.slice(1)], [cracked]])('어디에 멈춰 있든 결정을 모으고 오른쪽 끝까지 갈 수 있다', (broken) => {
    const store = load([...broken, ...find(/[34]/)])
    const right = find(/\./).filter((c) => c.x > map.block.x)
    const toEast = new Set(map.east.map((p) => pointKey(p.x, p.y)))
    // 핵융합에 결정을 다 써도 남은 것으로 암흑 에너지를 살 수 있다
    expect(right.length).toBeGreaterThanOrEqual(DARK_ENERGY_PRICE)
    for (const stop of explore(store, map.start).stops) {
      const { passed, hits } = explore(store, stop)
      expect(right.filter((c) => !passed.has(pointKey(c.x, c.y))), pointKey(stop.x, stop.y)).toEqual([])
      expect([...hits].some((key) => toEast.has(key))).toBe(true)
    }
  })

  it('맵 오른쪽 바깥은 확장 전까지 벽이다', () => {
    expect(cellType(load([]).getCell(map.width, 5)!)).toBe(CellType.WALL)
  })
})
