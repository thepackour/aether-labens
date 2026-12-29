// Package realtime 은 맵 변화를 SSE 로 밀어 준다.
//
//   - 이벤트마다 1씩 늘어나는 ID 를 붙인다.
//   - 최근 이벤트를 버퍼에 두어, 다시 연결하면 놓친 이벤트부터 보낸다.
//   - 버퍼보다 오래 끊겼으면 resync 를 보내 청크를 통째로 다시 받게 한다.
//   - 플레이어가 있는 청크 주변 3x3 청크의 이벤트만 보낸다.
package realtime

import (
	"encoding/json"
	"sync"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

const bufferSize = 2048

// 이벤트 이름은 프론트와 맞춘다.
const (
	PlayerJoined     = "player-joined"
	PlayerLeft       = "player-left"
	PlayerMoved      = "player-moved"
	PlayerUpdated    = "player-updated" // 위치는 그대로고 겉모습(전자 수, 색, 이펙트)이 바뀌었다
	PlayerTeleported = "player-teleported"
	CellChanged      = "cell-changed"
	BlockMoved       = "block-moved"
	BlockScored      = "block-scored"
	ZoneEvent        = "zone-event"     // 구역 이벤트가 열리거나 단계가 바뀌었다
	ZoneCollected    = "zone-collected" // 참가자가 이벤트 결정을 주웠다
	CrystalsAdded    = "crystals-added" // 재화가 새로 놓였다
	WorldExpanded    = "world-expanded"
	Resync           = "resync"
	Hello            = "hello"
)

type Event struct {
	ID     int64
	Type   string
	Data   json.RawMessage
	Points []world.Point // 비어 있으면 모두에게 보낸다
}

// Message 는 구독자에게 실제로 쓸 SSE 한 건이다.
type Message struct {
	ID   int64
	Type string
	Data json.RawMessage
}

type Subscriber struct {
	position func() world.Point
	ch       chan Message
	lastSent int64
	closed   bool
}

// C 는 이 구독자에게 보낼 메시지가 들어오는 채널이다. 구독이 끝나면 닫힌다.
func (s *Subscriber) C() <-chan Message { return s.ch }

type Broadcaster struct {
	mu     sync.Mutex
	seq    int64
	buffer []Event
	subs   map[*Subscriber]struct{}
}

func NewBroadcaster() *Broadcaster {
	return &Broadcaster{subs: map[*Subscriber]struct{}{}}
}

func (b *Broadcaster) LastEventID() int64 {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.seq
}

// Publish 는 명령 큐 안에서 부른다. 잠금 안에서 순서대로 넣으므로 구독자마다 ID 순서가 지켜진다.
func (b *Broadcaster) Publish(typ string, data any, points ...world.Point) Event {
	raw, err := json.Marshal(data)
	if err != nil {
		panic(err)
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.seq++
	e := Event{ID: b.seq, Type: typ, Data: raw, Points: append([]world.Point(nil), points...)}
	b.buffer = append(b.buffer, e)
	if len(b.buffer) > bufferSize {
		b.buffer = b.buffer[len(b.buffer)-bufferSize:]
	}
	for s := range b.subs {
		b.deliverLocked(s, e)
	}
	return e
}

// Subscribe 는 lastEventID 가 nil 이면 hello 를, 버퍼 밖이면 resync 를, 아니면 놓친 이벤트를 먼저 넣는다.
func (b *Broadcaster) Subscribe(position func() world.Point, lastEventID *int64) *Subscriber {
	s := &Subscriber{position: position, ch: make(chan Message, 512)}
	b.mu.Lock()
	defer b.mu.Unlock()
	current := b.seq
	switch {
	case lastEventID == nil:
		s.lastSent = current
		s.ch <- Message{ID: current, Type: Hello, Data: mustJSON(map[string]int64{"lastEventId": current})}
	default:
		missed, ok := b.missedSinceLocked(*lastEventID)
		if !ok {
			s.lastSent = current
			s.ch <- Message{ID: current, Type: Resync, Data: mustJSON(map[string]string{"reason": "too-old"})}
		} else {
			s.lastSent = *lastEventID
			for _, e := range missed {
				b.deliverLocked(s, e)
			}
		}
	}
	if !s.closed {
		b.subs[s] = struct{}{}
	}
	return s
}

func (b *Broadcaster) Unsubscribe(s *Subscriber) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.closeLocked(s)
}

func (b *Broadcaster) SubscriberCount() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return len(b.subs)
}

func (b *Broadcaster) missedSinceLocked(last int64) ([]Event, bool) {
	if last > b.seq {
		return nil, false // 서버가 다시 켜졌다
	}
	if last == b.seq {
		return nil, true
	}
	if len(b.buffer) == 0 || b.buffer[0].ID > last+1 {
		return nil, false
	}
	var out []Event
	for _, e := range b.buffer {
		if e.ID > last {
			out = append(out, e)
		}
	}
	return out, true
}

func (b *Broadcaster) deliverLocked(s *Subscriber, e Event) {
	if s.closed || e.ID <= s.lastSent {
		return
	}
	s.lastSent = e.ID
	if !relevant(e, s.position()) {
		return
	}
	select {
	case s.ch <- Message{ID: e.ID, Type: e.Type, Data: e.Data}:
	default:
		// 너무 밀린 구독자는 끊는다. 브라우저가 다시 붙으면 놓친 이벤트부터 받는다.
		b.closeLocked(s)
	}
}

func (b *Broadcaster) closeLocked(s *Subscriber) {
	if s.closed {
		return
	}
	s.closed = true
	delete(b.subs, s)
	close(s.ch)
}

func relevant(e Event, me world.Point) bool {
	if len(e.Points) == 0 {
		return true
	}
	pcx, pcy := me.ChunkX(), me.ChunkY()
	for _, p := range e.Points {
		if abs(p.ChunkX()-pcx) <= 1 && abs(p.ChunkY()-pcy) <= 1 {
			return true
		}
	}
	return false
}

func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func mustJSON(v any) json.RawMessage {
	raw, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return raw
}
