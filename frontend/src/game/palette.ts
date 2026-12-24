/** 우주 / 미지의 차원 테마 색. */
export const Palette = {
  background: 0x07020f,
  nebula: [0x2a0f5c, 0x0f2a5c, 0x4a0f4a],
  star: 0xd8d0ff,
  wallFill: 0x110826,
  /** 벽 네온은 흰색으로 그리고, 무지개 빛은 wallTint 필터가 얹는다 */
  wallNeon: [0xffffff, 0xffffff, 0xf2f0ff, 0xffffff],
  crackedCore: 0x1a0f33,
  glitchRed: 0xff2a6d,
  glitchCyan: 0x2af0ff,
  crystal: 0xc7a6ff,
  /** 이벤트 구역과 이벤트 결정. 초단파 에너지 색과 같다 */
  zone: 0xff9a4a,
  /** 이벤트에서 멈춰야 하는 칸 */
  target: 0xfff1a8,
  xray: 0x7f8dff,
  /** 열화상: 바깥(차가움)부터 가운데(뜨거움)까지 */
  heat: [0xc2247a, 0xff6a2a, 0xffd05a],
  /** 색상 블록 색 번호 0~5 */
  blocks: [0xff4fd8, 0x3ef0ff, 0xffd84f, 0x6bff8f, 0xff8a3e, 0x9a7aff],
  /** 플레이어 색 번호 0~7 */
  players: [0xff6b9a, 0x6bd5ff, 0xffd36b, 0x8dff6b, 0xc46bff, 0xff9b6b, 0x6bffd5, 0xff6bf0],
} as const

export const colorOf = (list: readonly number[], index: number) => list[((index % list.length) + list.length) % list.length]
