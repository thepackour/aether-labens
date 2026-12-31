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

/** 꾸미기로 바꾼 모습. 0 은 기본, 1 부터 고른 번호(game/look.ts) */
export interface Look {
  proton: number
  neutron: number
  electron: number
  orbit: number
  effect: number
  /** 이동 빛 모양 */
  trail: number
}

export interface PlayerInfo {
  id: string
  name: string
  colorIndex: number
  x: number
  y: number
  /** 지금 원소의 원자 번호 */
  element: number
  /** 상점에서 산 전자 수 */
  electrons: number
  look: Look
  /** 서버가 움직이는 AI 플레이어 */
  bot?: boolean
}

export interface MyPlayer extends PlayerInfo {
  crystals: number
  /** 다음 핵융합에 드는 입자의 값(에테르 결정). 마지막 원소면 0 */
  fusionCost: number
  /** 그중 이미 산 입자의 값 */
  fusionPaid: number
  colorMovesLeft: number
  /** 하루 최대 횟수. 감마선 에너지로 늘어난다. */
  colorMovesMax: number
  /** 카메라 반경(칸). 전자를 산 만큼 넓어진다. */
  viewRadius: number
  /** 아직 쓰지 않은 에너지 개수 */
  energy: Record<string, number>
  /** 자외선 에너지로 빛나는 색상 블록 */
  glowing: Point[]
  xrayLeft: number
  /** 열화상이 꺼질 때까지 남은 시간 */
  thermalMs: number
  /** 달성했지만 아직 화면에 알리지 않은 업적(달성한 순서) */
  newAchievements: string[]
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

/** 시작 화면 배경에 필요한 것 전부. 모두 같은 시점의 상태다. */
export interface SpectateData {
  world: WorldInfo
  /** 가장 최근에 움직인 플레이어 */
  player: PlayerInfo | null
  /** 카메라가 출발할 칸 */
  at: Point
  chunks: ChunkData[]
  event: ZoneEventState | null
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
  /** 에테르 클러스터를 색 칸에 넣어 나온 에테르 결정 수. 넣지 않았으면 0 */
  yield: number
  /** 이벤트 목표 칸에 멈춘 뒤 옮겨진 칸 */
  warp: Point | null
  me: MyPlayer
  eventId: number
}

export interface PlayerMovedEvent {
  id: string
  name: string
  colorIndex: number
  element: number
  electrons: number
  look: Look
  bot: boolean
  from: Point
  to: Point
  collected: Point[]
}

/** X선 에너지로 순간이동했다. x, y 는 도착한 자리. */
export interface PlayerTeleportedEvent extends PlayerInfo {
  from: Point
  collected: Point[]
}

export interface ShopOffer {
  id: string
  /** 다음에 살 때의 가격 */
  price: number
  owned: number
  /** 지금 가질 수 있는 최대 개수. null 이면 제한이 없다. */
  max: number | null
  onSale: boolean
}

/** 모두가 암흑 에너지를 보태는 맵 확장 모금함 */
export interface Expansion {
  price: number
  funded: number
  /** 맵이 넓어지는 데 필요한 사람 수 */
  goal: number
  /** 이번 확장에 이미 보탰는지 */
  joined: boolean
  /** 구글 계정을 연결해야 살 수 있는지 */
  needsGoogle: boolean
  widthChunks: number
  heightChunks: number
  nextWidthChunks: number
  nextHeightChunks: number
}

export interface WorldExpandedEvent {
  widthChunks: number
  heightChunks: number
}

export interface ShopData {
  offers: ShopOffer[]
  expansion: Expansion
  me: MyPlayer
}

export interface AchievementData {
  /** 달성한 업적과 달성한 때 */
  unlocked: Record<string, string>
  /** 지금까지 주운 에테르 결정. 상점에서 써도 줄지 않는다. */
  collected: number
  /** 한 번이라도 얻은 에너지의 종류 수 */
  energies: number
}

export interface RankEntry {
  /** 원소와 모은 결정이 모두 같으면 순위도 같다 */
  rank: number
  name: string
  colorIndex: number
  element: number
  /** 지금까지 모은 에테르 결정. 상점에서 써도 줄지 않는다. */
  earned: number
  mine: boolean
}

export interface RankingData {
  top: RankEntry[]
  /** 내 줄. 아직 순위에 들지 않았으면 null */
  me: RankEntry | null
  /** 순위에 든 사람 수 */
  total: number
}

export interface UseResult {
  me: MyPlayer
  from: Point
  collected: Point[]
}

export interface ZoneEntry {
  id: string
  name: string
  /** 주운 결정 수나 이동 수 */
  count: number
  /** 최적 경로: 시작한 자리에서의 최단 이동 수 */
  par: number
  /** 목표 칸에 멈췄는지 */
  done: boolean
  /** 베팅: 건 블록 이동 횟수 */
  stake: number
  /** 베팅: 건 에테르 결정 */
  crystalStake: number
  /** 받은 에테르 결정. 베팅에서 잃었으면 음수 */
  reward: number
  /** 베팅: 따거나(양수) 잃은(음수) 블록 이동 횟수 */
  moveReward: number
}

/** 맵의 한 구역에서 열리는 이벤트. 1분 동안 모은 다음, 모인 사람끼리 진행한다. */
export interface ZoneEventState {
  id: number
  kind: string
  phase: 'gathering' | 'betting' | 'running' | 'ended' | 'cancelled'
  /** 구역의 왼쪽 위 칸 */
  x: number
  y: number
  size: number
  /** 지금 단계의 남은 시간과 전체 시간 */
  leftMs: number
  totalMs: number
  /** 모으는 동안 구역 안에 있는 사람 수 */
  gathered: number
  /** 시작할 때 정해진 참가자. 성적순 */
  players: ZoneEntry[]
  /** 참가자만 주울 수 있는 이벤트 결정 */
  crystals: Point[]
  /** 멈춰야 하는 칸. held 는 참가자가 멈춰 있는지 */
  targets: (Point & { held: boolean })[]
  /** 협동: 지금까지 성공한 횟수와 전체 횟수 */
  round: number
  rounds: number
  minPlayers: number
  maxStake: number
  /** 결정을 거는 단위 */
  crystalUnit: number
  maxCrystalStake: number
}

/** 사람이 없는 청크에 에테르 결정이 새로 놓였다. */
export interface CrystalsAddedEvent {
  added: Point[]
}

export interface ZoneCollectedEvent {
  by: string
  /** 이 참가자가 지금까지 주운 수 */
  count: number
  collected: Point[]
}

export interface BlockMovedEvent {
  by: string
  from: Point
  to: Point
  /** 도착한 칸 */
  cell: number
  /** 블록이 떠난 칸 */
  left: number
}

/** 누군가 색상 블록을 같은 색 칸에 넣었다. */
export interface BlockScoredEvent {
  by: string
  at: Point
  color: number
}
