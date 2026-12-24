const DEPART_MS = 260
const XRAY_MS = 420
const REVEAL_MS = 320

export interface JumpFrame {
  /** 아직 출발한 칸에서 사라지는 중인지 */
  leaving: boolean
  /** 캐릭터의 가로·세로 배율과 진하기 */
  scaleX: number
  scaleY: number
  alpha: number
  /** 도착한 칸에 비치는 엑스레이 사진의 진하기 */
  photo: number
  /** 엑스레이 사진을 훑고 내려가는 빛의 자리. 0 이 맨 위, 1 이 맨 아래 */
  scan: number
  /** 카메라가 출발한 칸(0)에서 도착한 칸(1)으로 옮겨 간 정도 */
  camera: number
  done: boolean
}

const smooth = (k: number) => k * k * (3 - 2 * k)
const progress = (ms: number, start: number, length: number) => Math.min(1, Math.max(0, (ms - start) / length))

/** 순간이동을 시작하고 ms 가 지났을 때의 모습: 세로로 가늘어지며 사라지고, 도착한 칸에 윤곽이 비친 다음 나타난다. */
export function jumpFrame(ms: number): JumpFrame {
  const depart = progress(ms, 0, DEPART_MS)
  const xray = progress(ms, DEPART_MS, XRAY_MS)
  const reveal = progress(ms, DEPART_MS + XRAY_MS, REVEAL_MS)
  const leaving = depart < 1
  return {
    leaving,
    scaleX: leaving ? 1 - 0.96 * depart * depart : 1,
    scaleY: leaving ? 1 + 1.4 * depart * depart : 1,
    alpha: leaving ? 1 - depart ** 4 : smooth(reveal),
    photo: Math.min(1, xray * 4) * (1 - smooth(reveal)),
    scan: xray,
    camera: smooth(xray),
    done: reveal >= 1,
  }
}
