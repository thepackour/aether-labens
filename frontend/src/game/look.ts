import type { Look } from '../api/types'

/** 고를 수 있는 색. 번호 1 부터이고 0 은 기본색이다. 개수는 백엔드 player.LookColors 와 맞춘다. */
export const LOOK_COLORS: readonly { name: string; value: number }[] = [
  { name: '빨강', value: 0xff4d5e },
  { name: '주황', value: 0xff8a3e },
  { name: '노랑', value: 0xffd84f },
  { name: '연두', value: 0xb4f04a },
  { name: '초록', value: 0x4fe38a },
  { name: '청록', value: 0x35e6d2 },
  { name: '하늘', value: 0x5cc8ff },
  { name: '파랑', value: 0x5a7dff },
  { name: '보라', value: 0xa46bff },
  { name: '분홍', value: 0xff6bd0 },
  { name: '하양', value: 0xf6f4ff },
  { name: '먹색', value: 0x4a4368 },
]

/** 주변 이펙트. 번호 1 부터이고 0 은 없음이다. 개수는 백엔드 player.LookEffects 와 맞춘다. */
export const LOOK_EFFECTS = ['반짝임', '파문', '오로라', '혜성'] as const

/** 이동 빛 모양. 번호 1 부터이고 0 은 가운데 빛만 남는 기본이다. 개수는 백엔드 player.LookTrails 와 맞춘다. */
export const LOOK_TRAILS = ['사인파'] as const

export type LookSlot = keyof Look

export const DEFAULT_LOOK: Look = { proton: 0, neutron: 0, electron: 0, orbit: 0, effect: 0, trail: 0 }

export const lookColor = (index: number, fallback: number): number => LOOK_COLORS[index - 1]?.value ?? fallback

const SLOTS = Object.keys(DEFAULT_LOOK) as LookSlot[]

/** 바꾸는 데 드는 가시광선 에너지. 바꾸는 곳마다 1개, 기본으로 되돌리는 것은 공짜다. */
export function lookCost(from: Look, to: Look): number {
  return SLOTS.filter((s) => to[s] !== 0 && to[s] !== from[s]).length
}

export const sameLook = (a: Look, b: Look): boolean => SLOTS.every((s) => a[s] === b[s])
