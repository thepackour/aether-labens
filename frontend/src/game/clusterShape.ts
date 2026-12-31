type P = readonly [number, number]

/** 결정 하나: [기울기, 길이, 반폭]. 한 칸은 32 이고 원점은 클러스터의 가운데다. 뒤에 있는 것부터 그린다. */
export const SHARDS: readonly (readonly [number, number, number])[] = [
  [1.25, 13.5, 3.4],
  [-2.0, 13, 3.4],
  [2.75, 12.5, 3.6],
  [-0.75, 14, 3.8],
  [-2.85, 14.5, 4],
  [1.95, 14, 4],
  [0.32, 17, 5],
]

export const rotate = ([x, y]: P, a: number): P => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]

/** 위로 뻗은 결정 하나의 윤곽: 뿌리, 왼쪽 아래, 왼쪽 위, 끝, 오른쪽 위, 오른쪽 아래 */
export const shardPoints = (length: number, half: number): P[] => [
  [0, 0],
  [-half, -3.5],
  [-half, -length + half * 1.15],
  [0, -length],
  [half, -length + half * 1.15],
  [half, -3.5],
]

/**
 * 클러스터의 바깥 윤곽. 결정이 모두 가운데에서 자라므로, 가운데에서 모든 방향으로 가장 먼 점을 이으면 된다.
 * 한 직선 위에 있는 점은 뺀다.
 */
function outline(): P[] {
  const polygons = SHARDS.map(([tilt, length, half]) => shardPoints(length, half).map((p) => rotate(p, tilt)))
  const farthest = (angle: number): P => {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)]
    let far = 0
    for (const points of polygons) {
      points.forEach((p, i) => {
        const q = points[(i + 1) % points.length]
        const [ex, ey] = [q[0] - p[0], q[1] - p[1]]
        const den = dx * ey - dy * ex
        if (Math.abs(den) < 1e-9) return
        const along = (p[0] * dy - p[1] * dx) / den
        if (along >= -1e-9 && along <= 1 + 1e-9) far = Math.max(far, (p[0] * ey - p[1] * ex) / den)
      })
    }
    return [dx * far, dy * far]
  }

  const angles = Array.from({ length: 1440 }, (_, i) => (i / 1440) * Math.PI * 2 - Math.PI)
  for (const [x, y] of polygons.flat()) if (x || y) angles.push(Math.atan2(y, x))
  const points = angles.sort((a, b) => a - b).map(farthest)

  const kept: P[] = []
  points.forEach((p, i) => {
    const a = kept[kept.length - 1] ?? points[points.length - 1]
    const b = points[(i + 1) % points.length]
    const [ux, uy] = [p[0] - a[0], p[1] - a[1]]
    const [vx, vy] = [b[0] - p[0], b[1] - p[1]]
    const step = Math.hypot(ux, uy)
    if (step >= 0.02 && Math.abs(ux * vy - uy * vx) > 0.02 * step * Math.hypot(vx, vy)) kept.push(p)
  })
  return kept
}

export const OUTLINE = outline()

/** 색 칸에 겹쳐 그리는 윤곽. low 는 가장 어두울 때의 밝기다. */
export const RINGS = [
  { size: 1, width: 1.7, low: 0.28 },
  { size: 0.6, width: 1.4, low: 0.12 },
  { size: 0.2, width: 1.2, low: 0.12 },
] as const

/** 빛이 바깥 윤곽에서 안쪽까지 한 번 지나가는 시간 */
export const RESONANCE_MS = 2000

/** 윤곽의 밝기. 바깥부터 차례로 밝아졌다 어두워지고, 모든 칸이 같은 박자로 울린다. */
export function ringAlpha(ring: number, t: number): number {
  const { low } = RINGS[ring]
  const k = (((t / RESONANCE_MS - ring * 0.2) % 1) + 1) % 1
  const up = k < 0.15 ? k / 0.15 : k < 0.6 ? 1 - (k - 0.15) / 0.45 : 0
  return low + (1 - low) * up * up * (3 - 2 * up)
}
