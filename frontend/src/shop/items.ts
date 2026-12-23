import electron from '../assets/items/electron.svg?raw'
import gamma from '../assets/items/gamma.svg?raw'
import infrared from '../assets/items/infrared.svg?raw'
import microwave from '../assets/items/microwave.svg?raw'
import radio from '../assets/items/radio.svg?raw'
import ultraviolet from '../assets/items/ultraviolet.svg?raw'
import visible from '../assets/items/visible.svg?raw'
import xray from '../assets/items/xray.svg?raw'

/** 이름은 백엔드 internal/shop/catalog.go 와 맞춘다. 가격과 보유 개수는 서버가 준다. */
export type ItemId = 'electron' | EnergyId
export type EnergyId = 'radio' | 'microwave' | 'infrared' | 'visible' | 'ultraviolet' | 'xray' | 'gamma'

export interface ItemInfo {
  id: ItemId
  category: 'particle' | 'energy'
  name: string
  description: string
  color: string
  icon: string
  /** 파동 그림의 너비 안에 들어가는 물결 수. 에너지가 셀수록 파장이 짧다. */
  waves?: number
}

export const CATEGORIES = [
  { id: 'energy', name: '에너지' },
  { id: 'particle', name: '입자' },
] as const

export type CategoryId = (typeof CATEGORIES)[number]['id']

const energy = (id: EnergyId, name: string, color: string, waves: number, icon: string, description: string): ItemInfo => ({
  id, category: 'energy', name, color, waves, icon, description,
})

export const ITEMS: readonly ItemInfo[] = [
  {
    id: 'electron',
    category: 'particle',
    name: '전자',
    color: '#8fe9ff',
    icon: electron,
    description: '캐릭터 주위를 맴돌고 카메라가 조금 넓어져요. 원자 번호만큼만 가질 수 있어요.',
  },
  // 긴 파장부터 짧은 파장 순서
  energy('radio', '전파', '#ff5d6c', 1.5, radio, '블록 이동 횟수를 5회 채워요. 최대 횟수는 넘지 않아요.'),
  energy('microwave', '초단파', '#ff9a4a', 2.4, microwave, '지금 있는 자리에서 랜덤 이벤트가 일어나요.'),
  energy('infrared', '적외선', '#ffd05a', 3.6, infrared, '1분 동안 색 블록을 밀면 멈출 자리가 열화상으로 보여요.'),
  energy('visible', '가시광선', '#7dff9b', 5.2, visible, '입자와 궤도의 색, 주변 이펙트를 바꿀 때 써요.'),
  energy('ultraviolet', '자외선', '#4fd8ff', 7.4, ultraviolet, '주변 색 블록 하나가 빛나요. 그 블록을 색 칸에 넣으면 점수 +2.'),
  energy('xray', 'X선', '#7f8dff', 10.4, xray, '고른 칸으로 순간이동해요. 하루에 2번까지 쓸 수 있어요.'),
  energy('gamma', '감마선', '#d77bff', 14.5, gamma, '하루 블록 이동 횟수가 1회 늘어나요. 사면 바로 적용돼요.'),
]

export const itemInfo = (id: string): ItemInfo => ITEMS.find((i) => i.id === id)!

/** 가지고 있어서 지금 쓸 수 있는 에너지. 파장이 긴 것부터. */
export function heldEnergies(energy: Record<string, number>): EnergyId[] {
  return ITEMS.filter((i) => i.category === 'energy' && (energy[i.id] ?? 0) > 0).map((i) => i.id as EnergyId)
}

/** 화살표를 눌렀을 때 고를 에너지. 끝에서는 반대쪽으로 돌아간다. */
export function stepEnergy(held: EnergyId[], current: EnergyId | null, step: 1 | -1): EnergyId | null {
  if (!held.length) return null
  const i = current ? held.indexOf(current) : -1
  if (i < 0) return held[0]
  return held[(i + step + held.length) % held.length]
}

/** 고른 에너지를 다 쓰면 파장이 가장 가까운 다른 에너지로 옮긴다. */
export function keepSelection(held: EnergyId[], current: EnergyId | null): EnergyId | null {
  if (!held.length) return null
  if (!current) return held[0]
  const order = (id: EnergyId) => ITEMS.findIndex((i) => i.id === id)
  return held.reduce((best, id) =>
    Math.abs(order(id) - order(current)) < Math.abs(order(best) - order(current)) ? id : best,
  )
}
