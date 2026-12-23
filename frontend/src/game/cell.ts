/** 칸 1바이트: 상위 4비트 = 종류, 하위 4비트 = 내부 값. 백엔드 CellType 과 번호가 같아야 한다. */
export const CellType = {
  EMPTY: 0,
  WALL: 1,
  CRACKED: 2,
  COLOR: 3,
  GOAL: 4,
} as const

export type CellTypeCode = (typeof CellType)[keyof typeof CellType]

export const cellType = (cell: number): number => (cell & 0xf0) >> 4
export const cellValue = (cell: number): number => cell & 0x0f
export const makeCell = (type: number, value: number): number => ((type & 0xf) << 4) | (value & 0xf)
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
