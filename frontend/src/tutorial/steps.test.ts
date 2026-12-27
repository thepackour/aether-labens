import { describe, expect, it } from 'vitest'
import { currentStep, NOTHING_DONE, stepText, textParts, type Progress } from './steps'

const after = (...keys: (keyof Progress)[]): Progress => keys.reduce((p, k) => ({ ...p, [k]: true }), NOTHING_DONE)
const scored = after('moved', 'collected', 'cracked', 'scored')

describe('튜토리얼 단계', () => {
  it('맵에서는 이동, 결정, 금 간 블록, 색상 블록 순서로 안내한다', () => {
    expect(currentStep(NOTHING_DONE, null)).toBe('move')
    expect(currentStep(after('moved'), null)).toBe('crystal')
    expect(currentStep(after('moved', 'collected'), null)).toBe('crack')
    expect(currentStep(after('moved', 'collected', 'cracked'), null)).toBe('block')
  })

  it('핵융합까지 상점 안을 안내하고, 닫으면 상점 버튼으로 돌아간다', () => {
    expect(currentStep(scored, null)).toBe('shop')
    expect(currentStep(scored, 'energy')).toBe('particle')
    expect(currentStep(scored, 'particle')).toBe('requirements')
    expect(currentStep({ ...scored, checked: true }, 'particle')).toBe('fuse')
    expect(currentStep({ ...scored, checked: true }, null)).toBe('shop')
  })

  it('핵융합한 뒤에는 결정을 모아 맵을 확장한다', () => {
    const fused = { ...scored, checked: true, fused: true }
    expect(currentStep(fused, null)).toBe('gather')
    expect(currentStep({ ...fused, gathered: true }, null)).toBe('shop-again')
    expect(currentStep({ ...fused, gathered: true }, 'energy')).toBe('expansion')
    expect(currentStep({ ...fused, gathered: true }, 'expansion')).toBe('expand')
    expect(currentStep({ ...fused, gathered: true, expanded: true }, null)).toBe('exit')
  })

  it('이동 방법은 기기에 맞추고, 남은 충돌 횟수를 알려 준다', () => {
    expect(stepText('move', false, 0)).toBe('**wasd / 방향키**로 이동')
    expect(stepText('move', true, 0)).toBe('**스와이프**로 이동')
    expect(textParts(stepText('crack', false, 3)!)).toEqual([
      { text: '3번 충돌', strong: true },
      { text: '하여 파괴', strong: false },
    ])
  })
})
