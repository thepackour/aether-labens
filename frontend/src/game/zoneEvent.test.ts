import { describe, expect, it } from 'vitest'
import type { ZoneEventState } from '../api/types'
import { isInside, wayTo, withCount } from './zoneEvent'

const event: ZoneEventState = {
  id: 1, kind: 'crystals', phase: 'gathering', x: 10, y: 10, size: 17,
  leftMs: 60000, totalMs: 60000, gathered: 0, players: [], crystals: [],
}

describe('zoneEvent', () => {
  it('구역의 끝 칸까지 안으로 친다', () => {
    expect(isInside(event, { x: 26, y: 26 })).toBe(true)
    expect(isInside(event, { x: 27, y: 26 })).toBe(false)
    expect(wayTo(event, { x: 10, y: 10 })).toBeNull()
  })

  it('밖에서는 가까운 칸까지의 거리와 가운데 방향을 알려 준다', () => {
    expect(wayTo(event, { x: 5, y: 18 })).toEqual({ distance: 5, angle: 0 })
    expect(wayTo(event, { x: 18, y: 30 })).toEqual({ distance: 4, angle: -90 })
  })

  it('성적이 바뀌면 순위도 바뀐다', () => {
    const players = [{ id: 'a', name: 'a', count: 3 }, { id: 'b', name: 'b', count: 2 }]
    expect(withCount(players, 'b', 5).map((p) => p.id)).toEqual(['b', 'a'])
  })
})
