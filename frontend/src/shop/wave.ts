export interface WaveState {
  waves: number
  rgb: [number, number, number]
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

/** 파장은 로그로 섞는다. 그래야 긴 파장에서 짧은 파장까지 고르게 촘촘해진다. */
export function mixWave(a: WaveState, b: WaveState, k: number): WaveState {
  return {
    waves: a.waves * (b.waves / a.waves) ** k,
    rgb: a.rgb.map((v, i) => v + (b.rgb[i] - v) * k) as WaveState['rgb'],
  }
}

/** 양 끝이 잦아드는 사인파의 SVG 경로. 가운데를 기준으로 촘촘해져 바뀔 때 한쪽으로 쏠리지 않는다. */
export function wavePath(waves: number, phase: number, width: number, height: number): string {
  const amplitude = height / 2 - 3
  const steps = Math.max(48, Math.ceil(waves * 14))
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const y = height / 2 - amplitude * Math.sin(Math.PI * u) ** 0.6 * Math.sin((u - 0.5) * waves * 2 * Math.PI - phase)
    d += `${i ? 'L' : 'M'}${(u * width).toFixed(1)} ${y.toFixed(2)}`
  }
  return d
}
