import { describe, expect, it } from 'vitest'
import { heldEnergies, keepSelection, stepEnergy } from './items'

describe('에너지 고르기', () => {
  it('가진 에너지만 파장이 긴 순서로 나온다', () => {
    expect(heldEnergies({ xray: 1, radio: 2, ultraviolet: 0 })).toEqual(['radio', 'xray'])
  })

  it('화살표로 넘기고 끝에서 돌아온다', () => {
    const held = heldEnergies({ radio: 1, infrared: 1, xray: 1 })
    expect(stepEnergy(held, 'radio', 1)).toBe('infrared')
    expect(stepEnergy(held, 'xray', 1)).toBe('radio')
    expect(stepEnergy(held, 'radio', -1)).toBe('xray')
    expect(stepEnergy([], 'radio', 1)).toBeNull()
  })

  it('다 쓰면 가장 가까운 파장으로 옮긴다', () => {
    expect(keepSelection(['radio', 'xray'], 'ultraviolet')).toBe('xray')
    expect(keepSelection(['radio', 'xray'], 'radio')).toBe('radio')
    expect(keepSelection([], 'radio')).toBeNull()
  })
})
