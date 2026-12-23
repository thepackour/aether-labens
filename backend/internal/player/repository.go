package player

import (
	"sync"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

// Repository 는 모든 플레이어를 메모리에 들고 있다. 서버가 켜질 때 DB 에서 불러오고,
// 바뀐 플레이어는 persistence 가 주기적으로 DB 에 쓴다. 위치 색인은 접속 중인 플레이어만 담는다.
type Repository struct {
	mu        sync.RWMutex
	byID      map[string]*Player
	byToken   map[string]*Player
	occupancy map[world.Point]*Player
}

func NewRepository() *Repository {
	return &Repository{
		byID:      map[string]*Player{},
		byToken:   map[string]*Player{},
		occupancy: map[world.Point]*Player{},
	}
}

func (r *Repository) Save(p *Player) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.byID[p.ID] = p
	r.byToken[p.TokenHash] = p
}

func (r *Repository) ByID(id string) (*Player, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.byID[id]
	return p, ok
}

func (r *Repository) ByTokenHash(hash string) (*Player, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.byToken[hash]
	return p, ok
}

func (r *Repository) All() []*Player {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*Player, 0, len(r.byID))
	for _, p := range r.byID {
		out = append(out, p)
	}
	return out
}

func (r *Repository) Online() []*Player {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*Player, 0, len(r.occupancy))
	for _, p := range r.occupancy {
		out = append(out, p)
	}
	return out
}

// OnlineAt 은 그 칸에 서 있는 접속 중 플레이어다.
func (r *Repository) OnlineAt(pt world.Point) (*Player, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.occupancy[pt]
	return p, ok
}

// Reindex 는 접속 상태나 위치가 바뀌었을 때 위치 색인을 맞춘다.
func (r *Repository) Reindex(p *Player, previous *world.Point) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if previous != nil && r.occupancy[*previous] == p {
		delete(r.occupancy, *previous)
	}
	pos := p.Position()
	if p.Online() {
		r.occupancy[pos] = p
	} else if r.occupancy[pos] == p {
		delete(r.occupancy, pos)
	}
}
