import type { AchievementData, ChunkData, Direction, Look, MoveResult, MyPlayer, PlayerInfo, Point, RankingData, ShopData, SpectateData, UseResult, WorldInfo, ZoneEventState } from './types'

const BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')
const TOKEN_KEY = 'aether-labens.token'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export function apiUrl(path: string): string {
  return `${BASE}${path}`
}

export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const token = tokenStore.get()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const res = await fetch(apiUrl(path), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    let code = 'UNKNOWN'
    let message = `요청이 실패했습니다 (${res.status})`
    try {
      const err = await res.json()
      code = err.code ?? code
      message = err.message ?? message
    } catch {
      // 본문이 JSON 이 아니다
    }
    throw new ApiError(res.status, code, message)
  }
  return (await res.json()) as T
}

/** 상점 창이 쓰는 요청. 튜토리얼은 서버 대신 자기 상점을 끼운다. */
export type ShopApi = Pick<typeof api, 'shop' | 'buy' | 'fuse'>

export const api = {
  world: () => request<WorldInfo>('GET', '/api/world'),
  chunk: (cx: number, cy: number) => request<ChunkData>('GET', `/api/world/chunks/${cx}/${cy}`),
  /** 지금 열린 구역 이벤트 */
  zoneEvent: () => request<{ event: ZoneEventState | null; lastEventId: number }>('GET', '/api/event'),
  /** 베팅 이벤트에 걸 블록 이동 횟수와 에테르 결정을 정한다. */
  bet: (stake: number, crystals: number) => request<unknown>('POST', '/api/event/bet', { stake, crystals }),
  /** 시작 화면 배경에 필요한 것 전부 */
  spectate: () => request<SpectateData>('GET', '/api/spectate'),
  /** 가장 최근에 움직인 플레이어. 접속한 사람이 없으면 null */
  featured: () => request<{ player: PlayerInfo | null }>('GET', '/api/featured'),
  createPlayer: (name: string) => request<MyPlayer>('POST', '/api/players', { name }),
  me: () => request<MyPlayer>('GET', '/api/players/me'),
  authConfig: () => request<{ googleClientId: string }>('GET', '/api/auth/config'),
  /** 구글 계정에 저장된 진행도를 불러온다. 처음 온 계정이면 name 으로 새로 만든다. */
  googleLogin: (credential: string, name?: string) =>
    request<MyPlayer>('POST', '/api/auth/google/login', { credential, name }),
  /** 지금 게스트의 진행도를 구글 계정에 저장한다. */
  googleLink: (credential: string) => request<MyPlayer>('POST', '/api/auth/google/link', { credential }),
  logout: () => request<unknown>('POST', '/api/auth/logout'),
  movePlayer: (direction: Direction) => request<MoveResult>('POST', '/api/moves/player', { direction }),
  /** aspect 는 화면의 가로/세로 비율. 서버가 화면에 보이는 블록인지 판단할 때 쓴다. */
  moveBlock: (x: number, y: number, direction: Direction, aspect: number) =>
    request<MoveResult>('POST', '/api/moves/block', { x, y, direction, aspect }),
  shop: () => request<ShopData>('GET', '/api/shop'),
  /** 산 양성자와 중성자로 다음 원소가 된다. */
  fuse: () => request<ShopData>('POST', '/api/fusion'),
  buy: (item: string) => request<ShopData>('POST', '/api/shop/buy', { item }),
  /** 가시광선 에너지를 써서 캐릭터 모습을 바꾼다. */
  restyle: (look: Look) => request<MyPlayer>('POST', '/api/look', look),
  achievements: () => request<AchievementData>('GET', '/api/achievements'),
  /** 화면에 알린 업적을 기록해, 다시 접속해도 또 알리지 않게 한다. */
  seeAchievements: (ids: string[]) => request<unknown>('POST', '/api/achievements/seen', { ids }),
  /** 접속하지 않은 사람까지 모두 견준 순위 */
  ranking: () => request<RankingData>('GET', '/api/ranking'),
  /** target 은 X선으로 갈 칸, aspect 는 화면의 가로/세로 비율 */
  useItem: (item: string, target: Point | undefined, aspect: number) =>
    request<UseResult>('POST', '/api/items/use', { item, target, aspect }),
}

/** index.html 이 스크립트를 받는 동안 미리 요청해 둔 시작 화면 배경. 한 번만 쓰고, 없거나 실패했으면 null */
export async function earlySpectate(): Promise<SpectateData | null> {
  const early = window.earlySpectate
  window.earlySpectate = undefined
  try {
    const res = await early
    return res?.ok ? ((await res.json()) as SpectateData) : null
  } catch {
    return null
  }
}
