import type { CategoryId } from '../shop/items'

export type Step =
  | 'move'
  | 'crystal'
  | 'crack'
  | 'block'
  | 'shop'
  | 'particle'
  | 'requirements'
  | 'fuse'
  | 'gather'
  | 'shop-again'
  | 'expansion'
  | 'expand'
  | 'exit'

/** 지금까지 해낸 것. 한번 참이 되면 되돌아가지 않는다. */
export interface Progress {
  moved: boolean
  collected: boolean
  cracked: boolean
  scored: boolean
  /** 핵융합에 필요한 것을 확인하고 넘겼는지 */
  checked: boolean
  fused: boolean
  gathered: boolean
  expanded: boolean
}

export const NOTHING_DONE: Progress = {
  moved: false,
  collected: false,
  cracked: false,
  scored: false,
  checked: false,
  fused: false,
  gathered: false,
  expanded: false,
}

/** 지금 안내할 단계. 상점을 닫거나 다른 탭으로 가면 그 단계로 자연히 돌아간다. shop 은 열린 탭이고, 닫혀 있으면 null */
export function currentStep(p: Progress, shop: CategoryId | null): Step {
  if (!p.moved) return 'move'
  if (!p.collected) return 'crystal'
  if (!p.cracked) return 'crack'
  if (!p.scored) return 'block'
  if (!p.fused) {
    if (!shop) return 'shop'
    if (shop !== 'particle') return 'particle'
    return p.checked ? 'fuse' : 'requirements'
  }
  if (!p.gathered) return 'gather'
  if (!p.expanded) {
    if (!shop) return 'shop-again'
    return shop === 'expansion' ? 'expand' : 'expansion'
  }
  return 'exit'
}

/** 안내 문구. **굵게** 표시한 말은 강조한다. */
export function stepText(step: Step, touch: boolean, hits: number): string | null {
  switch (step) {
    case 'move':
      return `**${touch ? '스와이프' : 'wasd / 방향키'}**로 이동`
    case 'crystal':
    case 'gather':
      return '**에테르 결정**을 수집'
    case 'crack':
      return `**${hits}번 충돌**하여 파괴`
    case 'block':
      return '**에테르 클러스터**를 클릭 후 **같은 색상의 칸**으로 이동하여 **에테르 결정 획득**'
    case 'shop':
    case 'shop-again':
      return '**상점**으로 이동'
    case 'particle':
      return '**입자** 탭으로 이동'
    case 'requirements':
      return '**핵융합**에 필요한 **입자** 확인'
    case 'fuse':
      return '필요한 입자 구매 후 **핵융합** 클릭'
    case 'expansion':
      return '**맵 확장** 탭으로 이동'
    case 'expand':
      return '**암흑 에너지**를 구매하여 **맵 확장**'
    case 'exit':
      return null
  }
}

export interface TextPart {
  text: string
  strong: boolean
}

export function textParts(text: string): TextPart[] {
  return text
    .split('**')
    .map((part, i) => ({ text: part, strong: i % 2 === 1 }))
    .filter((part) => part.text)
}
