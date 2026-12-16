/** 우주 / 미지의 차원 테마 색. */
export const Palette = {
  background: 0x07020f,
  nebula: [0x2a0f5c, 0x0f2a5c, 0x4a0f4a],
  star: 0xd8d0ff,
  wallFill: 0x110826,
  wallNeon: [0x3ef0ff, 0x3ef0ff, 0x7a5cff, 0x3ef0ff],
  crackedCore: 0x1a0f33,
  glitchRed: 0xff2a6d,
  glitchCyan: 0x2af0ff,
  crystal: 0xc7a6ff,
  trail: 0xffffff,
  /** 색상 블록 색 번호 0~5 */
  blocks: [0xff4fd8, 0x3ef0ff, 0xffd84f, 0x6bff8f, 0xff8a3e, 0x9a7aff],
  /** 플레이어 색 번호 0~7 */
  players: [0xff6b9a, 0x6bd5ff, 0xffd36b, 0x8dff6b, 0xc46bff, 0xff9b6b, 0x6bffd5, 0xff6bf0],
} as const

export const colorOf = (list: readonly number[], index: number) => list[((index % list.length) + list.length) % list.length]
