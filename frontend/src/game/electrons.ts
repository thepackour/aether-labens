/** 전자껍질마다 들어가는 전자 수: 2, 8, 8, 2 */
const SHELLS = [2, 8, 8, 2]

export interface Orbit {
  /** 이 궤도의 전자 수 */
  count: number
  radius: number
  /** 궤도면이 기울어진 방향 */
  tilt: number
  /** 라디안/ms. 바깥 궤도일수록 느리고, 이웃 궤도와 반대로 돈다. */
  speed: number
}

export function orbitsOf(electrons: number): Orbit[] {
  const orbits: Orbit[] = []
  for (let i = 0, left = electrons; i < SHELLS.length && left > 0; i++) {
    const count = Math.min(left, SHELLS[i])
    orbits.push({ count, radius: 21 + i * 5, tilt: -0.45 + i * 0.95, speed: (i % 2 ? -1 : 1) * (0.0022 - i * 0.0004) })
    left -= count
  }
  return orbits
}
