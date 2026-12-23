/** 원자 번호 순서. 점수가 오르면 수소에서 시작해 다음 원소로 업그레이드된다. */
const ELEMENTS: readonly (readonly [symbol: string, name: string])[] = [
  ['H', '수소'], ['He', '헬륨'], ['Li', '리튬'], ['Be', '베릴륨'], ['B', '붕소'],
  ['C', '탄소'], ['N', '질소'], ['O', '산소'], ['F', '플루오린'], ['Ne', '네온'],
  ['Na', '나트륨'], ['Mg', '마그네슘'], ['Al', '알루미늄'], ['Si', '규소'], ['P', '인'],
  ['S', '황'], ['Cl', '염소'], ['Ar', '아르곤'], ['K', '칼륨'], ['Ca', '칼슘'],
]

export const MAX_ATOMIC_NUMBER = ELEMENTS.length

/** 헬륨이 되는 점수. 그다음 경계부터는 GROWTH 배씩 커진다. */
const FIRST_UPGRADE = 5
const GROWTH = 2

/** 칼슘까지의 전자껍질 수용량(K, L, M, N) */
const SHELL_CAPACITY = [2, 8, 8, 2]

export interface Atom {
  number: number
  symbol: string
  name: string
  /** 안쪽 껍질부터 전자 수 */
  shells: number[]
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
  const [symbol, name] = ELEMENTS[number - 1]
  return {
    number,
    symbol,
    name,
    shells: shellsOf(number),
    from: scoreFor(number),
    next: number < MAX_ATOMIC_NUMBER ? scoreFor(number + 1) : null,
  }
}

function shellsOf(electrons: number): number[] {
  const shells: number[] = []
  for (const capacity of SHELL_CAPACITY) {
    if (electrons <= 0) break
    shells.push(Math.min(electrons, capacity))
    electrons -= capacity
  }
  return shells
}
