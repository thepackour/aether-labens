/**
 * 원자 번호 순서. 수소에서 시작해, 점수를 채우고 양성자와 중성자를 사서 핵융합하면 다음 원소가 된다.
 * 점수 경계와 중성자 수는 백엔드 internal/player/atom.go 와 맞춘다.
 * 중성자 수는 자연에 가장 많은 동위원소 기준.
 */
const ELEMENTS: readonly (readonly [symbol: string, name: string, neutrons: number])[] = [
  ['H', '수소', 0], ['He', '헬륨', 2], ['Li', '리튬', 4], ['Be', '베릴륨', 5], ['B', '붕소', 6],
  ['C', '탄소', 6], ['N', '질소', 7], ['O', '산소', 8], ['F', '플루오린', 10], ['Ne', '네온', 10],
  ['Na', '나트륨', 12], ['Mg', '마그네슘', 12], ['Al', '알루미늄', 14], ['Si', '규소', 14], ['P', '인', 16],
  ['S', '황', 16], ['Cl', '염소', 18], ['Ar', '아르곤', 22], ['K', '칼륨', 20], ['Ca', '칼슘', 20],
]

export const MAX_ATOMIC_NUMBER = ELEMENTS.length

/** 헬륨 핵융합에 필요한 점수. 그다음 경계부터는 GROWTH 배씩 커진다. */
const FIRST_UPGRADE = 5
const GROWTH = 1.3

export interface Atom {
  /** 원자 번호 = 양성자 수 */
  number: number
  symbol: string
  name: string
  neutrons: number
  /** 이 원소가 되는 데 필요했던 점수 */
  from: number
  /** 다음 원소가 되는 데 필요한 점수. 마지막 원소면 null */
  next: number | null
}

/** 이 원자 번호가 되는 데 필요한 점수: 0, 5, 7, 8, 11, 14 … */
export function scoreFor(atomicNumber: number): number {
  return atomicNumber <= 1 ? 0 : Math.round(FIRST_UPGRADE * GROWTH ** (atomicNumber - 2))
}

/** 원자 번호로 원소를 찾는다. 원소는 서버가 정하고, 점수만으로는 올라가지 않는다(상점의 핵융합). */
export function atomOf(atomicNumber: number): Atom {
  const number = Math.min(Math.max(1, atomicNumber), MAX_ATOMIC_NUMBER)
  const [symbol, name, neutrons] = ELEMENTS[number - 1]
  return {
    number,
    symbol,
    name,
    neutrons,
    from: scoreFor(number),
    next: number < MAX_ATOMIC_NUMBER ? scoreFor(number + 1) : null,
  }
}
