export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface NucleonPacking {
  /** 핵자 반지름을 1로 둔 중심 좌표 */
  positions: Vec3[]
  /** 중심에서 가장 바깥 핵자 표면까지의 거리 */
  extent: number
}

const cache = new Map<number, NucleonPacking>()

/**
 * 반지름 1인 핵자 count 개를 원점에 둥글게 뭉친다.
 * 중심으로 당기고 겹치면 밀어내기를 되풀이한다. 난수를 쓰지 않아 누가 그려도 같은 모양이다.
 */
export function packNucleons(count: number): NucleonPacking {
  const cached = cache.get(count)
  if (cached) return cached

  // 구 안에 고르게 퍼진 나선에서 시작
  const golden = Math.PI * (3 - Math.sqrt(5))
  const spread = 2 * Math.cbrt(count)
  const ps: Vec3[] = Array.from({ length: count }, (_, i) => {
    if (count === 1) return { x: 0, y: 0, z: 0 }
    const y = 1 - (2 * (i + 0.5)) / count
    const ring = Math.sqrt(1 - y * y)
    const d = spread * Math.cbrt(((i * 7) % count + 0.5) / count)
    return { x: Math.cos(i * golden) * ring * d, y: y * d, z: Math.sin(i * golden) * ring * d }
  })

  const minDistance = 1.8 // 살짝 겹쳐서 붙어 보이게
  for (let step = 0; step < 400; step++) {
    // 세게 당겨 자리를 잡은 뒤 살짝만 당겨 겹침을 푼다
    const pull = step < 340 ? 0.08 : 0.01
    for (const p of ps) {
      p.x -= p.x * pull
      p.y -= p.y * pull
      p.z -= p.z * pull
    }
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const dx = ps[j].x - ps[i].x
        const dy = ps[j].y - ps[i].y
        const dz = ps[j].z - ps[i].z
        const d = Math.hypot(dx, dy, dz) || 1e-6
        if (d >= minDistance) continue
        const push = (minDistance - d) / 2 / d
        ps[i].x -= dx * push
        ps[i].y -= dy * push
        ps[i].z -= dz * push
        ps[j].x += dx * push
        ps[j].y += dy * push
        ps[j].z += dz * push
      }
    }
  }

  const packing = { positions: ps, extent: Math.max(...ps.map((p) => Math.hypot(p.x, p.y, p.z))) + 1 }
  cache.set(count, packing)
  return packing
}
