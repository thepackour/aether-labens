/**
 * 원자 번호 순서. 점수가 오르면 수소에서 시작해 다음 원소로 업그레이드된다.
 * 중성자 수는 자연에 가장 많은 동위원소 기준.
 */
const ELEMENTS: readonly (readonly [symbol: string, name: string, neutrons: number])[] = [
  ['H', '수소', 0], ['He', '헬륨', 2], ['Li', '리튬', 4], ['Be', '베릴륨', 5], ['B', '붕소', 6],
  ['C', '탄소', 6], ['N', '질소', 7], ['O', '산소', 8], ['F', '플루오린', 10], ['Ne', '네온', 10],
  ['Na', '나트륨', 12], ['Mg', '마그네슘', 12], ['Al', '알루미늄', 14], ['Si', '규소', 14], ['P', '인', 16],
  ['S', '황', 16], ['Cl', '염소', 18], ['Ar', '아르곤', 22], ['K', '칼륨', 20], ['Ca', '칼슘', 20],
]

export const MAX_ATOMIC_NUMBER = ELEMENTS.length

/** 헬륨이 되는 점수. 그다음 경계부터는 GROWTH 배씩 커진다. */
const FIRST_UPGRADE = 5
const GROWTH = 2

export interface Atom {
  /** 원자 번호 = 양성자 수 */
  number: number
  symbol: string
  name: string
  neutrons: number
  /** 이 원소가 되는 점수 */
  from: number
  /** 다음 원소가 되는 점수. 마지막 원소면 null */
  next: number | null
}

/** 이 원자 번호가 되는 데 필요한 점수: 0, 5, 10, 20, 40, 80 … */
export function scoreFor(atomicNumber: number): number {
  return atomicNumber <= 1 ? 0 : FIRST_UPGRADE * GROWTH ** (atomicNumber - 2)
}

export function atomicNumberOf(score: number): number {
  let n = 1
  while (n < MAX_ATOMIC_NUMBER && score >= scoreFor(n + 1)) n++
  return n
}

export function atomOf(score: number): Atom {
  const number = atomicNumberOf(score)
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
