package persistence

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// Snapshotter 는 바뀐 청크·플레이어·재화를 주기적으로 저장한다. 서버가 내려갈 때도 한 번 더 저장한다.
type Snapshotter struct {
	Store    *Store
	World    *world.World
	Players  *player.Repository
	Crystals *crystal.Field
	Queue    *world.Queue
	mu       sync.Mutex
}

type snapshot struct {
	chunks   []ChunkRow
	players  []PlayerRow
	crystals []world.Point
}

func (s snapshot) empty() bool {
	return len(s.chunks) == 0 && len(s.players) == 0 && s.crystals == nil
}

// Flush 는 저장한 청크·플레이어 수를 돌려준다.
func (s *Snapshotter) Flush() (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	var snap snapshot
	if err := s.Queue.Run(func() error {
		snap = s.capture()
		return nil
	}); err != nil {
		return 0, err
	}
	if snap.empty() {
		return 0, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := s.Store.Save(ctx, snap.chunks, snap.players, snap.crystals); err != nil {
		// 다음 주기에 다시 쓰도록 표시를 되돌린다
		s.Queue.Submit(func() { s.restoreDirty(snap) })
		return 0, err
	}
	return len(snap.chunks) + len(snap.players), nil
}

func (s *Snapshotter) Run(interval time.Duration, stop <-chan struct{}) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			if _, err := s.Flush(); err != nil {
				slog.Error("DB 저장 실패, 다음 주기에 다시 시도합니다", "err", err)
			}
		case <-stop:
			return
		}
	}
}

func (s *Snapshotter) capture() snapshot {
	var snap snapshot
	for _, c := range s.World.Chunks() {
		if c.TakeDirty() {
			snap.chunks = append(snap.chunks, ChunkRow{CX: c.CX, CY: c.CY, Cells: c.Bytes()})
		}
	}
	for _, p := range s.Players.All() {
		if p.TakeDirty() {
			row := PlayerRowOf(p)
			if p.TakeSessionsDirty() {
				row.Sessions = append([]string{}, p.Sessions()...)
			}
			snap.players = append(snap.players, row)
		}
	}
	if s.Crystals.TakeDirty() {
		snap.crystals = s.Crystals.Snapshot()
	}
	return snap
}

func (s *Snapshotter) restoreDirty(snap snapshot) {
	for _, c := range snap.chunks {
		s.World.Chunk(c.CX, c.CY).MarkDirty()
	}
	for _, r := range snap.players {
		if p, ok := s.Players.ByID(r.ID); ok {
			p.MarkDirty()
			if r.Sessions != nil {
				p.MarkSessionsDirty()
			}
		}
	}
	if snap.crystals != nil {
		s.Crystals.MarkDirty()
	}
}
