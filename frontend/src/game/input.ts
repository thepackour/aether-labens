import type { Direction } from '../api/types'

const KEYS: Record<string, Direction> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyW: 'UP',
  KeyS: 'DOWN',
  KeyA: 'LEFT',
  KeyD: 'RIGHT',
}

const SWIPE_MIN = 24

export interface InputHandlers {
  direction: (d: Direction) => void
  tap: (screenX: number, screenY: number) => void
  cancel: () => void
  /** 상점처럼 게임을 덮는 화면이 떠 있으면 false */
  enabled: () => boolean
}

/** 방향키·WASD, 모바일 스와이프, 탭(색상 블록 선택). 해제 함수를 돌려준다. */
export function bindInput(target: HTMLElement, handlers: InputHandlers): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (!handlers.enabled() || e.target instanceof HTMLInputElement) return
    const d = KEYS[e.code]
    if (d) {
      e.preventDefault()
      if (!e.repeat) handlers.direction(d)
    } else if (e.code === 'Escape') {
      handlers.cancel()
    }
  }

  let start: { x: number; y: number; id: number } | null = null
  const onDown = (e: PointerEvent) => {
    start = { x: e.clientX, y: e.clientY, id: e.pointerId }
  }
  const onUp = (e: PointerEvent) => {
    if (!start || start.id !== e.pointerId) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    start = null
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) {
      const rect = target.getBoundingClientRect()
      handlers.tap(e.clientX - rect.left, e.clientY - rect.top)
      return
    }
    if (Math.abs(dx) > Math.abs(dy)) handlers.direction(dx > 0 ? 'RIGHT' : 'LEFT')
    else handlers.direction(dy > 0 ? 'DOWN' : 'UP')
  }

  window.addEventListener('keydown', onKey)
  target.addEventListener('pointerdown', onDown)
  target.addEventListener('pointerup', onUp)
  return () => {
    window.removeEventListener('keydown', onKey)
    target.removeEventListener('pointerdown', onDown)
    target.removeEventListener('pointerup', onUp)
  }
}
