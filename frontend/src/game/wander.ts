import type { Point } from '../api/types'

/** 떠도는 빠르기(칸/초) */
const SPEED = 1.2
/** 방향을 바꾸는 데 걸리는 시간. 클수록 완만하게 돈다 */
const TURN_MS = 3500
/** 목적지에 이만큼 가까워지면 다음 목적지를 고른다(칸) */
const ARRIVE = 5
/** 볼 만한 곳에서 이만큼 안쪽을 돌아다닌다(칸) */
const NEARBY = 14
/** 맵 바깥이 넓게 보이지 않게 가장자리에서 띄우는 칸 수 */
const MARGIN = 12

/** 맵 위를 천천히 떠도는 점. 시작 화면 배경의 카메라가 이 점을 비춘다. */
export class Wander {
  private velocity: Point = { x: 0, y: 0 }
  private goal: Point

  constructor(
    public at: Point,
    private readonly width: number,
    private readonly height: number,
    /** 볼 만한 곳. 다음 목적지를 이 둘레에서 고른다 */
    private readonly interest: () => Point | null = () => null,
    private readonly random: () => number = Math.random,
  ) {
    this.at = this.inside(at)
    this.goal = this.pick()
  }

  step(ms: number): Point {
    if (distance(this.at, this.goal) < ARRIVE) this.goal = this.pick()
    const left = distance(this.at, this.goal) || 1
    const k = 1 - Math.exp(-ms / TURN_MS)
    this.velocity.x += (((this.goal.x - this.at.x) / left) * SPEED - this.velocity.x) * k
    this.velocity.y += (((this.goal.y - this.at.y) / left) * SPEED - this.velocity.y) * k
    this.at = this.inside({
      x: this.at.x + (this.velocity.x * ms) / 1000,
      y: this.at.y + (this.velocity.y * ms) / 1000,
    })
    return this.at
  }

  /** 볼 만한 곳이 있으면 그 둘레의 한 곳, 없으면 맵의 아무 곳이나 */
  private pick(): Point {
    const near = this.interest()
    if (!near) return this.inside({ x: this.random() * this.width, y: this.random() * this.height })
    return this.inside({ x: near.x + (this.random() * 2 - 1) * NEARBY, y: near.y + (this.random() * 2 - 1) * NEARBY })
  }

  private inside(p: Point): Point {
    return { x: clamp(p.x, this.width), y: clamp(p.y, this.height) }
  }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (v: number, size: number) => Math.min(size - MARGIN, Math.max(MARGIN, v))
