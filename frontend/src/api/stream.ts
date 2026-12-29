import { apiUrl } from './client'

export type StreamHandler = (type: string, id: number, data: unknown) => void

const EVENT_TYPES = [
  'hello', 'resync', 'player-joined', 'player-left', 'player-moved', 'player-updated', 'player-teleported',
  'cell-changed', 'block-moved', 'block-scored', 'zone-event', 'zone-collected', 'crystals-added', 'world-expanded',
]

/**
 * 서버 → 클라이언트 SSE 스트림.
 * 브라우저 EventSource 가 끊기면 알아서 다시 붙고, Last-Event-ID 헤더로 놓친 이벤트부터 받는다.
 */
export class GameStream {
  private source: EventSource | null = null

  constructor(
    /** /api/stream?token= 이나 /api/stream/watch?cx=&cy= */
    private readonly path: string,
    private readonly onEvent: StreamHandler,
    private readonly onStatus: (status: 'open' | 'reconnecting' | 'closed') => void,
  ) {}

  open() {
    this.close()
    const source = new EventSource(apiUrl(this.path))
    this.source = source
    for (const type of EVENT_TYPES) {
      source.addEventListener(type, (e) => {
        const msg = e as MessageEvent<string>
        this.onEvent(type, Number(msg.lastEventId), JSON.parse(msg.data))
      })
    }
    source.onopen = () => this.onStatus('open')
    source.onerror = () => {
      // CLOSED 면 서버가 연결 자체를 거절했다(토큰 만료 등). 아니면 브라우저가 다시 붙는 중이다.
      this.onStatus(source.readyState === EventSource.CLOSED ? 'closed' : 'reconnecting')
    }
  }

  close() {
    this.source?.close()
    this.source = null
  }
}
