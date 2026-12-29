import { describe, expect, it } from 'vitest'
import type { MyPlayer } from '../api/types'
import { DEFAULT_LOOK } from '../game/look'
import { shouldOfferSave } from './savePrompt'

const me = (patch: Partial<MyPlayer>): MyPlayer => ({
  id: 'a',
  name: '별',
  colorIndex: 0,
  x: 0,
  y: 0,
  element: 1,
  crystals: 0,
  fusionCost: 22,
  fusionPaid: 0,
  colorMovesLeft: 10,
  colorMovesMax: 10,
  viewRadius: 10,
  electrons: 0,
  look: DEFAULT_LOOK,
  energy: {},
  glowing: [],
  xrayLeft: 2,
  thermalMs: 0,
  newAchievements: [],
  googleLinked: false,
  ...patch,
})

describe('shouldOfferSave', () => {
  it('게스트가 헬륨이 되면 권한다', () => {
    expect(shouldOfferSave(me({ crystals: 5 }), null)).toBe(false)
    expect(shouldOfferSave(me({ element: 2 }), null)).toBe(true)
  })
  it('이미 연결했거나 나중에를 눌렀으면 권하지 않는다', () => {
    expect(shouldOfferSave(me({ element: 2, googleLinked: true }), null)).toBe(false)
    expect(shouldOfferSave(me({ element: 2 }), 'a')).toBe(false)
    expect(shouldOfferSave(me({ element: 2 }), '다른 플레이어')).toBe(true)
  })
})
