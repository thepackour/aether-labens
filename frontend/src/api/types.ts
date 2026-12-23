export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'

export interface Point {
  x: number
  y: number
}

export interface WorldInfo {
  chunkSize: number
  widthChunks: number
  heightChunks: number
  viewRadius: number
  dailyColorMoves: number
}

export interface PlayerInfo {
  id: string
  name: string
  colorIndex: number
  x: number
  y: number
  /** 캐릭터 원소를 정하는 점수 */
  score: number
}

export interface MyPlayer extends PlayerInfo {
  crystals: number
  colorMovesLeft: number
  /** 구글 계정에 저장된 플레이어인지. 아니면 이 기기에만 있는 게스트다. */
  googleLinked: boolean
  token?: string | null
}

export interface ChunkData {
  cx: number
  cy: number
  /** 1024바이트 칸 데이터(Base64) */
  cells: string
  crystals: Point[]
  players: PlayerInfo[]
  lastEventId: number
}

export interface CellChange {
  x: number
  y: number
  cell: number
}

export interface MoveResult {
  from: Point
  to: Point
  collected: Point[]
  changedCells: CellChange[]
  /** 이번 이동으로 얻은 점수 */
  scored: number
  me: MyPlayer
  eventId: number
}

export interface PlayerMovedEvent {
  id: string
  name: string
  colorIndex: number
  score: number
  from: Point
  to: Point
  collected: Point[]
}

export interface BlockMovedEvent {
  by: string
  from: Point
  to: Point
  cell: number
}

/** 누군가 색상 블록을 같은 색 칸에 넣었다. */
export interface BlockScoredEvent {
  by: string
  at: Point
  color: number
  /** 넣은 플레이어의 새 점수 */
  score: number
}
