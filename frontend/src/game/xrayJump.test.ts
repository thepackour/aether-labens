import { describe, expect, it } from 'vitest'
import { jumpFrame } from './xrayJump'

describe('X선 순간이동 연출', () => {
  it('출발한 칸에서 세로로 가늘어지며 사라진다', () => {
    const [start, late] = [jumpFrame(0), jumpFrame(240)]
    expect(start).toMatchObject({ leaving: true, scaleX: 1, scaleY: 1, alpha: 1, photo: 0, camera: 0 })
    expect(late.scaleX).toBeLessThan(0.3)
    expect(late.scaleY).toBeGreaterThan(2)
  })

  it('도착한 칸에 윤곽이 먼저 비치고 나서 캐릭터가 나타난다', () => {
    const photo = jumpFrame(600)
    expect(photo).toMatchObject({ leaving: false, alpha: 0, photo: 1 })
    expect(jumpFrame(5000)).toMatchObject({ scaleX: 1, scaleY: 1, alpha: 1, photo: 0, camera: 1, done: true })
  })
})
