import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS, achievementInfo, nameParts, withRo } from './achievements'

describe('업적 목록', () => {
  it('원소가 바뀔 때마다 핵융합 업적이 하나씩 있다', () => {
    expect(achievementInfo('fusion-2')).toMatchObject({ name: '수소 핵융합', description: '헬륨으로 업그레이드' })
    expect(achievementInfo('fusion-3')).toMatchObject({ name: '헬륨 핵융합', description: '리튬으로 업그레이드' })
    expect(achievementInfo('fusion-20')).toMatchObject({ name: '칼륨 핵융합', description: '칼슘으로 업그레이드' })
    expect(achievementInfo('fusion-21')).toBeUndefined()
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length)
  })

  it('받침에 맞게 (으)로를 붙인다', () => {
    expect(['탄소', '인', '알루미늄', '물'].map(withRo)).toEqual(['탄소로', '인으로', '알루미늄으로', '물로'])
  })

  it('E, m, c, ² 만 굵게 쓴다', () => {
    const parts = nameParts(achievementInfo('ether-merch')!.name)
    expect(parts.filter((p) => p.bold).map((p) => p.text)).toEqual(['E', 'm', 'c', '²'])
    expect(parts.map((p) => p.text).join('')).toBe('Ether=merch²')
  })
})
