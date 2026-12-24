import { describe, expect, it } from 'vitest'
import type { ZoneEntry, ZoneEventState } from '../api/types'
import { isInside, resultOf, rewardText, wayTo, wayToTarget, withCount } from './zoneEvent'

const event: ZoneEventState = {
  id: 1, kind: 'crystals', phase: 'gathering', x: 10, y: 10, size: 17,
  leftMs: 60000, totalMs: 60000, gathered: 0, players: [], crystals: [],
  targets: [], round: 0, rounds: 5, minPlayers: 1, maxStake: 5, crystalUnit: 10, maxCrystalStake: 50,
}

const entry = (id: string, patch: Partial<ZoneEntry> = {}): ZoneEntry =>
  ({ id, name: id, count: 0, par: 0, done: false, stake: 0, crystalStake: 0, reward: 0, moveReward: 0, ...patch })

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
    const players = [entry('a', { count: 3 }), entry('b', { count: 2 })]
    expect(withCount(players, 'b', 5).map((p) => p.id)).toEqual(['b', 'a'])
  })

  it('비어 있는 목표 칸 가운데 가까운 쪽을 알려 준다', () => {
    const targets = [{ x: 11, y: 10, held: true }, { x: 20, y: 10, held: false }, { x: 10, y: 14, held: false }]
    expect(wayToTarget({ ...event, targets }, { x: 10, y: 10 })).toEqual({ distance: 4, angle: 90 })
    expect(wayToTarget(event, { x: 10, y: 10 })).toBeNull()
  })

  it('종류마다 성적과 보상을 다르게 적는다', () => {
    expect(resultOf('path', entry('a', { count: 5, par: 4, done: true }))).toBe('5회 / 최단 4회')
    expect(resultOf('bet', entry('a', { stake: 3 }))).toBe('3회')
    expect(resultOf('bet', entry('a', { stake: 3, crystalStake: 20 }))).toBe('3회 · 결정 20')
    expect(resultOf('bet', entry('a'))).toBe('-')
    expect(rewardText('bet', entry('a', { moveReward: 8 }))).toBe('블록 이동 +8')
    expect(rewardText('bet', entry('a', { moveReward: 8, reward: 40 }))).toBe('블록 이동 +8 · 에테르 결정 +40')
    expect(rewardText('bet', entry('a', { reward: -30 }))).toBe('에테르 결정 −30')
    expect(rewardText('coop', entry('a', { reward: 8 }))).toBe('에테르 결정 +8')
    expect(rewardText('path', entry('a'))).toBeNull()
  })
})
