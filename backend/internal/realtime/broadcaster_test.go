package realtime

import (
	"testing"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

func drain(s *Subscriber) []Message {
	var out []Message
	for {
		select {
		case m, ok := <-s.C():
			if !ok {
				return out
			}
			out = append(out, m)
		default:
			return out
		}
	}
}

func at(x, y int) func() world.Point { return func() world.Point { return world.Point{X: x, Y: y} } }

func TestHelloThenEvents(t *testing.T) {
	b := NewBroadcaster()
	b.Publish(CellChanged, map[string]int{"x": 1}, world.Point{X: 1, Y: 1})
	s := b.Subscribe(at(1, 1), nil)
	b.Publish(CellChanged, map[string]int{"x": 2}, world.Point{X: 2, Y: 2})
	got := drain(s)
	if len(got) != 2 || got[0].Type != Hello || got[0].ID != 1 || got[1].ID != 2 {
		t.Fatalf("got %+v", got)
	}
}

func TestResumeSendsMissedEvents(t *testing.T) {
	b := NewBroadcaster()
	for i := 0; i < 5; i++ {
		b.Publish(CellChanged, i, world.Point{X: 1, Y: 1})
	}
	last := int64(3)
	got := drain(b.Subscribe(at(1, 1), &last))
	if len(got) != 2 || got[0].ID != 4 || got[1].ID != 5 {
		t.Fatalf("got %+v", got)
	}
}

func TestTooOldOrRestartedGetsResync(t *testing.T) {
	b := NewBroadcaster()
	for i := 0; i < bufferSize+10; i++ {
		b.Publish(CellChanged, i)
	}
	old := int64(1)
	if got := drain(b.Subscribe(at(1, 1), &old)); len(got) != 1 || got[0].Type != Resync {
		t.Fatalf("got %+v", got)
	}
	future := int64(999999)
	if got := drain(b.Subscribe(at(1, 1), &future)); len(got) != 1 || got[0].Type != Resync {
		t.Fatalf("got %+v", got)
	}
}

func TestOnlyNearbyChunks(t *testing.T) {
	b := NewBroadcaster()
	s := b.Subscribe(at(5, 5), nil)                      // 청크 (0,0)
	b.Publish(CellChanged, 1, world.Point{X: 40, Y: 40}) // (1,1) 이웃
	b.Publish(CellChanged, 2, world.Point{X: 80, Y: 80}) // (2,2) 먼 곳
	b.Publish(Resync, 3)                                 // 전체
	got := drain(s)
	if len(got) != 3 || got[1].ID != 1 || got[2].ID != 3 {
		t.Fatalf("got %+v", got)
	}
}
