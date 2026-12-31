import type { MyPlayer } from '../api/types'

/**
 * 원자 번호 순서. 수소에서 시작해, 양성자와 중성자를 사서 핵융합하면 다음 원소가 된다.
 * 중성자 수는 백엔드 internal/player/atom.go 와 맞춘다.
 * 중성자 수는 자연에 가장 많은 동위원소 기준.
 */
const ELEMENTS: readonly (readonly [symbol: string, name: string, neutrons: number])[] = [
  ['H', '수소', 0], ['He', '헬륨', 2], ['Li', '리튬', 4], ['Be', '베릴륨', 5], ['B', '붕소', 6],
  ['C', '탄소', 6], ['N', '질소', 7], ['O', '산소', 8], ['F', '플루오린', 10], ['Ne', '네온', 10],
  ['Na', '나트륨', 12], ['Mg', '마그네슘', 12], ['Al', '알루미늄', 14], ['Si', '규소', 14], ['P', '인', 16],
  ['S', '황', 16], ['Cl', '염소', 18], ['Ar', '아르곤', 22], ['K', '칼륨', 20], ['Ca', '칼슘', 20],
]

export const MAX_ATOMIC_NUMBER = ELEMENTS.length

export interface Atom {
  /** 원자 번호 = 양성자 수 */
  number: number
  symbol: string
  name: string
  neutrons: number
}

/** 원자 번호로 원소를 찾는다. 원소는 서버가 정한다(상점의 핵융합). */
export function atomOf(atomicNumber: number): Atom {
  const number = Math.min(Math.max(1, atomicNumber), MAX_ATOMIC_NUMBER)
  const [symbol, name, neutrons] = ELEMENTS[number - 1]
  return {
    number,
    symbol,
    name,
    neutrons,
  }
}

/** 다음 핵융합에 드는 결정을 얼마나 모았는지(0~1). 이미 산 입자의 값도 모은 것으로 친다. 마지막 원소면 1 */
export function fusionProgress(me: Pick<MyPlayer, 'crystals' | 'fusionCost' | 'fusionPaid'>): number {
  return me.fusionCost ? Math.min(1, (me.fusionPaid + me.crystals) / me.fusionCost) : 1
}
