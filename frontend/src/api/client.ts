import type { ChunkData, Direction, MoveResult, MyPlayer, WorldInfo } from './types'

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

export const api = {
  world: () => request<WorldInfo>('GET', '/api/world'),
  chunk: (cx: number, cy: number) => request<ChunkData>('GET', `/api/world/chunks/${cx}/${cy}`),
  createPlayer: (name: string) => request<MyPlayer>('POST', '/api/players', { name }),
  me: () => request<MyPlayer>('GET', '/api/players/me'),
  movePlayer: (direction: Direction) => request<MoveResult>('POST', '/api/moves/player', { direction }),
  moveBlock: (x: number, y: number, direction: Direction) =>
    request<MoveResult>('POST', '/api/moves/block', { x, y, direction }),
}
