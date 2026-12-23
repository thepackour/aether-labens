/** 맵 앞뒤에 떠 있는 장식 블록의 배치. 실제 맵과 무관해서 서버 없이 좌표 해시만으로 정한다. */

export interface ParallaxLayerSpec {
  /**
   * 맵을 1로 둔 원근 배율. 크기와 움직이는 속도에 똑같이 곱한다.
   * 1보다 작으면 맵 뒤(작고 느림), 크면 맵 앞(크고 빠름).
   */
  depth: number
  /** 블록 후보 자리 간격(층 좌표 칸) */
  spacing: number
  /** 자리마다 블록이 있을 확률 */
  density: number
  seed: number
}

export interface ParallaxBlock {
  key: string
  /** 왼쪽 위 칸(층 좌표) */
  x: number
  y: number
  shape: number
}

export interface CellRect {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** 맵의 벽처럼 정사각 칸을 이어 붙인 모양. [x, y] 칸 목록 */
export const PARALLAX_SHAPES: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]],
  [[0, 0], [1, 0]],
  [[0, 0], [0, 1]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [0, 2]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [1, 1], [2, 1]],
]

/** 가장 큰 모양의 한 변(칸) */
export const PARALLAX_MAX_SIZE = 3

export function shapeSize(shape: number): { w: number; h: number } {
  const cells = PARALLAX_SHAPES[shape]
  return { w: Math.max(...cells.map((c) => c[0])) + 1, h: Math.max(...cells.map((c) => c[1])) + 1 }
}

/** 0 이상 1 미만. 같은 입력이면 늘 같은 값 */
export function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}

/** area(층 좌표) 에 걸칠 수 있는 블록 전부 */
export function blocksIn(layer: ParallaxLayerSpec, area: CellRect): ParallaxBlock[] {
  const { spacing, density, seed } = layer
  const blocks: ParallaxBlock[] = []
  // 블록은 자기 자리 안에서만 흩어지게 해서 서로 겹치지 않는다
  const jitter = Math.max(0, spacing - PARALLAX_MAX_SIZE)
  for (let gy = Math.floor(area.y0 / spacing); gy <= Math.floor(area.y1 / spacing); gy++) {
    for (let gx = Math.floor(area.x0 / spacing); gx <= Math.floor(area.x1 / spacing); gx++) {
      if (hash(gx, gy, seed) >= density) continue
      blocks.push({
        key: `${gx},${gy}`,
        x: gx * spacing + hash(gx, gy, seed + 1) * jitter,
        y: gy * spacing + hash(gx, gy, seed + 2) * jitter,
        shape: Math.floor(hash(gx, gy, seed + 3) * PARALLAX_SHAPES.length),
      })
    }
  }
  return blocks
}

/**
 * 맵 앞 블록의 진하기(0~1). 화면 가운데에 있는 내 캐릭터 주변에서는 사라져 플레이를 가리지 않는다.
 * @param distance 화면 중심에서 블록까지 가장 가까운 거리. 화면 짧은 변의 절반이 1
 */
export function frontVisibility(distance: number): number {
  const k = Math.min(1, Math.max(0, (distance - 0.3) / 0.5))
  return k * k * (3 - 2 * k)
}
