import type { Point, ZoneEntry, ZoneEventState } from '../api/types'

/** 종류 이름은 백엔드 internal/event 의 kinds 와 맞춘다. */
const KIND_NAMES: Record<string, string> = { crystals: '에테르 결정 이벤트' }

export const kindName = (kind: string) => KIND_NAMES[kind] ?? '이벤트'

/** 화면이 들고 있는 이벤트. 기기 시계가 달라도 맞게, 받은 때를 기준으로 끝나는 때를 잡는다. */
export interface ZoneEvent extends ZoneEventState {
  /** 지금 단계가 끝나는 때(performance.now 기준) */
  endsAt: number
}

export const toZoneEvent = (state: ZoneEventState, now: number): ZoneEvent => ({ ...state, endsAt: now + state.leftMs })

export const isInside = (e: ZoneEventState, p: Point) =>
  p.x >= e.x && p.y >= e.y && p.x < e.x + e.size && p.y < e.y + e.size

/** 구역 밖이면 가장 가까운 구역 칸까지의 거리(칸)와 구역 가운데로 가는 방향(도, 오른쪽이 0). 안이면 null. */
export function wayTo(e: ZoneEventState, p: Point): { distance: number; angle: number } | null {
  if (isInside(e, p)) return null
  const gap = (v: number, from: number) => Math.max(from - v, 0, v - (from + e.size - 1))
  const half = (e.size - 1) / 2
  return {
    distance: Math.round(Math.hypot(gap(p.x, e.x), gap(p.y, e.y))),
    angle: Math.round((Math.atan2(e.y + half - p.y, e.x + half - p.x) * 180) / Math.PI),
  }
}

/** 참가자 한 명의 성적을 고치고 성적순으로 다시 세운다. */
export function withCount(players: ZoneEntry[], id: string, count: number): ZoneEntry[] {
  return players.map((p) => (p.id === id ? { ...p, count } : p)).sort((a, b) => b.count - a.count)
}
