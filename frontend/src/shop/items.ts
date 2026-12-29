/** 이름은 백엔드 internal/shop/catalog.go 와 맞춘다. 가격과 보유 개수는 서버가 준다. */
export type ItemId = 'proton' | 'neutron' | 'electron' | 'darkenergy' | EnergyId
export type EnergyId = 'radio' | 'microwave' | 'infrared' | 'visible' | 'ultraviolet' | 'xray' | 'gamma'

export interface ItemInfo {
  id: ItemId
  category: 'particle' | 'energy' | 'expansion'
  name: string
  description: string
  color: string
  /** 파동 그림의 너비 안에 들어가는 물결 수. 에너지가 셀수록 파장이 짧다. */
  waves?: number
}

export const CATEGORIES = [
  { id: 'energy', name: '에너지' },
  { id: 'particle', name: '입자' },
  { id: 'expansion', name: '맵 확장' },
] as const

export type CategoryId = (typeof CATEGORIES)[number]['id']

const energy = (id: EnergyId, name: string, color: string, waves: number, description: string): ItemInfo => ({
  id, category: 'energy', name, color, waves, description,
})

export const ITEMS: readonly ItemInfo[] = [
  {
    id: 'proton',
    category: 'particle',
    name: '양성자',
    color: '#ff7a8a',
    description: '핵융합의 재료다. 하나 더하면 다음 원소가 된다.',
  },
  {
    id: 'neutron',
    category: 'particle',
    name: '중성자',
    color: '#b9bdd6',
    description: '핵융합의 재료다. 양성자끼리 밀어내는 핵을 붙잡아 준다.',
  },
  {
    id: 'electron',
    category: 'particle',
    name: '전자',
    color: '#8fe9ff',
    description: '캐릭터 주위를 맴돌고 카메라가 조금 넓어진다. 원자 번호만큼만 가질 수 있다.',
  },
  // 긴 파장부터 짧은 파장 순서
  energy('radio', '전파', '#ff5d6c', 1.5, '블록 이동 횟수를 5회 채운다. 최대 횟수는 넘지 않는다.'),
  energy('microwave', '초단파', '#ff9a4a', 2.4, '있는 자리에 이벤트를 연다. 1분 동안 모인 사람끼리 진행한다.'),
  energy('infrared', '적외선', '#ffd05a', 3.6, '1분 동안 에테르 클러스터를 밀면 멈출 자리가 열화상으로 보인다.'),
  energy('visible', '가시광선', '#7dff9b', 5.2, '입자와 궤도의 색, 이펙트, 이동 빛을 바꿀 때 쓴다.'),
  energy('ultraviolet', '자외선', '#4fd8ff', 7.4, '주변 에테르 클러스터 하나가 빛난다. 색 칸에 넣으면 에테르 결정이 5배로 나온다.'),
  energy('xray', 'X선', '#7f8dff', 10.4, '고른 칸으로 순간이동한다. 하루에 2번까지 쓸 수 있다.'),
  energy('gamma', '감마선', '#d77bff', 14.5, '하루 블록 이동 횟수가 1회 늘어난다. 사면 바로 적용된다.'),
  {
    id: 'darkenergy',
    category: 'expansion',
    name: '암흑 에너지',
    color: '#a78bff',
    description: '플레이어들이 각각 최대 1회 구매할 수 있다. 일정 개수가 모이면 맵이 확장되고, 구매 횟수는 초기화된다.',
  },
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
