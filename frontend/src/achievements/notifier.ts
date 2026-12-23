/** 한 업적을 보여 주는 시간과, 다음 업적까지 비워 두는 시간. */
export const SHOW_MS = 3600
export const GAP_MS = 700

/**
 * 달성한 업적을 하나씩 순서대로 알린다. 여러 개가 한꺼번에 와도 겹치지 않는다.
 * 끝까지 보여 준 업적만 onSeen 으로 알려서, 도중에 나가면 다음 접속 때 다시 나온다.
 */
export class AchievementNotifier {
  private readonly known = new Set<string>()
  private queue: string[] = []
  private current: string | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private paused = false

  constructor(
    /** id 가 null 이면 숨긴다. idle 은 더 알릴 업적이 없다는 뜻이다. */
    private readonly onChange: (id: string | null, idle: boolean) => void,
    private readonly onSeen: (id: string) => void,
  ) {}

  /** 서버가 준 "아직 알리지 않은 업적". 응답마다 같은 업적이 또 와도 한 번만 알린다. */
  push(ids: readonly string[]) {
    const fresh = ids.filter((id) => !this.known.has(id))
    if (!fresh.length) return
    for (const id of fresh) this.known.add(id)
    this.queue.push(...fresh)
    if (this.current === null && this.timer === undefined) this.next()
    else this.emit()
  }

  /** 상점처럼 화면을 덮는 창이 떠 있는 동안 멈춘다. 보여 주던 업적은 창을 닫으면 처음부터 다시 보여 준다. */
  setPaused(paused: boolean) {
    if (this.paused === paused) return
    this.paused = paused
    this.clear()
    if (!paused) {
      this.wait(GAP_MS)
      return
    }
    if (this.current !== null) this.queue.unshift(this.current)
    this.current = null
    this.emit()
  }

  stop() {
    this.clear()
    this.paused = true
  }

  private next() {
    if (this.paused) return
    this.current = this.queue.shift() ?? null
    this.emit()
    if (this.current === null) return
    this.timer = setTimeout(() => {
      this.onSeen(this.current!)
      this.current = null
      this.emit()
      this.wait(GAP_MS)
    }, SHOW_MS)
  }

  private wait(ms: number) {
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.next()
    }, ms)
  }

  private clear() {
    clearTimeout(this.timer)
    this.timer = undefined
  }

  private emit() {
    this.onChange(this.current, this.current === null && this.queue.length === 0)
  }
}
