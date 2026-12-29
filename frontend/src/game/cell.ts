/** 칸 1바이트: 상위 4비트 = 종류, 하위 4비트 = 내부 값. 백엔드 CellType 과 번호가 같아야 한다. */
export const CellType = {
  EMPTY: 0,
  WALL: 1,
  CRACKED: 2,
  COLOR: 3,
  GOAL: 4,
} as const

export type CellTypeCode = (typeof CellType)[keyof typeof CellType]

/** 5~10 은 색 번호 0~5 의 색 칸 위에 멈춘 색상 블록이다. cellType 은 COLOR 로 읽는다. */
const COLOR_OVER_GOAL = 5
const COLOR_COUNT = 6

const rawType = (cell: number): number => (cell & 0xf0) >> 4
const isOverGoal = (cell: number): boolean => rawType(cell) >= COLOR_OVER_GOAL && rawType(cell) < COLOR_OVER_GOAL + COLOR_COUNT

export const cellType = (cell: number): number => (isOverGoal(cell) ? CellType.COLOR : rawType(cell))
export const cellValue = (cell: number): number => cell & 0x0f
export const makeCell = (type: number, value: number): number => ((type & 0xf) << 4) | (value & 0xf)
/** 이 칸에 색상 블록이 올라온 칸. 색 칸이었다면 밑에 그대로 남는다. */
export const withBlock = (cell: number, color: number): number =>
  makeCell(cellType(cell) === CellType.GOAL ? COLOR_OVER_GOAL + cellValue(cell) : CellType.COLOR, color)
/** 색상 블록이 떠난 뒤의 칸. 밑에 깔린 색 칸이 있으면 다시 드러난다. */
export const withoutBlock = (cell: number): number =>
  isOverGoal(cell) ? makeCell(CellType.GOAL, rawType(cell) - COLOR_OVER_GOAL) : makeCell(CellType.EMPTY, 0)
/** 부딪히면 멈추는 칸인지. 색 칸은 그냥 지나간다. */
export const isSolid = (cell: number): boolean => {
  const type = cellType(cell)
  return type === CellType.WALL || type === CellType.CRACKED || type === CellType.COLOR
}

export function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
