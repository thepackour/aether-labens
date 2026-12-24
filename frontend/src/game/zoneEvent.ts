import type { Point, ZoneEntry, ZoneEventState } from '../api/types'

/** 종류 이름은 백엔드 internal/event 의 kinds 와 맞춘다. */
const KINDS: Record<string, { name: string; rule: string }> = {
  crystals: { name: '에테르 결정 이벤트', rule: '쏟아진 결정을 먼저 줍는다.' },
  path: { name: '최적 경로 이벤트', rule: '가장 적은 이동으로 목표 칸에 멈춘다.' },
  bet: { name: '베팅 이벤트', rule: '블록 이동이나 결정을 걸고 목표 칸에 먼저 멈춘다.' },
  coop: { name: '협동 이벤트', rule: '모든 발판에 동시에 멈춘다.' },
}

export const kindName = (kind: string) => KINDS[kind]?.name ?? '이벤트'
export const kindRule = (kind: string) => KINDS[kind]?.rule ?? ''

/** 순위표에 적을 성적 */
export function resultOf(kind: string, p: ZoneEntry): string {
  if (kind === 'path') return p.done ? `${p.count}회 / 최단 ${p.par}회` : `${p.count}회`
  if (kind === 'bet') return [p.stake && `${p.stake}회`, p.crystalStake && `결정 ${p.crystalStake}`].filter(Boolean).join(' · ') || '-'
  return String(p.count)
}

/** 받은 보상이나 베팅에서 잃은 것. 결정 이벤트는 주운 개수가 곧 보상이라 따로 적지 않는다. */
export function rewardText(kind: string, p: ZoneEntry): string | null {
  if (kind === 'crystals') return null
  const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`)
  return [p.moveReward && `블록 이동 ${signed(p.moveReward)}`, p.reward && `에테르 결정 ${signed(p.reward)}`].filter(Boolean).join(' · ') || null
}

/** 아직 아무도 멈추지 않은 목표 칸 가운데 가장 가까운 칸까지의 거리와 방향 */
export function wayToTarget(e: ZoneEventState, p: Point) {
  const ways = e.targets.filter((t) => !t.held).map((t) => wayTo({ x: t.x, y: t.y, size: 1 }, p))
  return ways.filter((w) => w !== null).sort((a, b) => a.distance - b.distance)[0] ?? null
}

/** 화면이 들고 있는 이벤트. 기기 시계가 달라도 맞게, 받은 때를 기준으로 끝나는 때를 잡는다. */
export interface ZoneEvent extends ZoneEventState {
  /** 지금 단계가 끝나는 때(performance.now 기준) */
  endsAt: number
}

export const toZoneEvent = (state: ZoneEventState, now: number): ZoneEvent => ({ ...state, endsAt: now + state.leftMs })

type Area = Pick<ZoneEventState, 'x' | 'y' | 'size'>

export const isInside = (e: Area, p: Point) =>
  p.x >= e.x && p.y >= e.y && p.x < e.x + e.size && p.y < e.y + e.size

/** 구역 밖이면 가장 가까운 구역 칸까지의 거리(칸)와 구역 가운데로 가는 방향(도, 오른쪽이 0). 안이면 null. */
export function wayTo(e: Area, p: Point): { distance: number; angle: number } | null {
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
