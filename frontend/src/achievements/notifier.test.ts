import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AchievementNotifier, GAP_MS, SHOW_MS } from './notifier'

describe('AchievementNotifier', () => {
  let shown: (string | null)[]
  let seen: string[]
  let idle: boolean
  let n: AchievementNotifier

  beforeEach(() => {
    vi.useFakeTimers()
    shown = []
    seen = []
    idle = true
    n = new AchievementNotifier(
      (id, i) => {
        if (shown.at(-1) !== id) shown.push(id)
        idle = i
      },
      (id) => seen.push(id),
    )
  })
  afterEach(() => vi.useRealTimers())

  it('동시에 달성한 업적을 간격을 두고 순서대로 보여 준다', () => {
    n.push(['a', 'b'])
    expect(shown).toEqual(['a'])
    vi.advanceTimersByTime(SHOW_MS)
    expect(shown).toEqual(['a', null])
    expect(seen).toEqual(['a'])
    expect(idle).toBe(false)
    vi.advanceTimersByTime(GAP_MS)
    expect(shown).toEqual(['a', null, 'b'])
    vi.advanceTimersByTime(SHOW_MS)
    expect(seen).toEqual(['a', 'b'])
    expect(idle).toBe(true)
  })

  it('이미 받은 업적은 다시 알리지 않고, 쉬는 사이에 온 업적은 간격을 지킨다', () => {
    n.push(['a'])
    n.push(['a'])
    vi.advanceTimersByTime(SHOW_MS + GAP_MS / 2)
    n.push(['a', 'b'])
    expect(shown).toEqual(['a', null])
    vi.advanceTimersByTime(GAP_MS / 2)
    expect(shown).toEqual(['a', null, 'b'])
  })

  it('다 알린 뒤 한참 지나서 온 업적은 바로 보여 준다', () => {
    n.push(['a'])
    vi.advanceTimersByTime(SHOW_MS + GAP_MS * 3)
    n.push(['b'])
    expect(shown).toEqual(['a', null, 'b'])
  })

  it('창이 떠 있는 동안 미뤘다가 닫으면 보여 준다', () => {
    n.push(['a'])
    vi.advanceTimersByTime(SHOW_MS / 2)
    n.setPaused(true)
    n.push(['b'])
    vi.advanceTimersByTime(SHOW_MS * 3)
    expect(shown).toEqual(['a', null])
    expect(seen).toEqual([])
    n.setPaused(false)
    vi.advanceTimersByTime(GAP_MS)
    expect(shown.at(-1)).toBe('a')
    vi.advanceTimersByTime(SHOW_MS + GAP_MS)
    expect(shown.at(-1)).toBe('b')
  })
})
