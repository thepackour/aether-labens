package player

import (
	"slices"
	"sync"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

// Repository 는 모든 플레이어를 메모리에 들고 있다. 서버가 켜질 때 DB 에서 불러오고,
// 바뀐 플레이어는 persistence 가 주기적으로 DB 에 쓴다. 위치 색인은 접속 중인 플레이어만 담는다.
type Repository struct {
	mu        sync.RWMutex
	byID      map[string]*Player
	byToken   map[string]*Player
	byGoogle  map[string]*Player
	occupancy map[world.Point]*Player
	// away 는 접속하지 않은 플레이어가 돌아올 칸마다 몇 명인지, awayAt 은 그 플레이어가 어느 칸에 세어져 있는지다.
	away   map[world.Point]int
	awayAt map[*Player]world.Point
}

func NewRepository() *Repository {
	return &Repository{
		byID:      map[string]*Player{},
		byToken:   map[string]*Player{},
		byGoogle:  map[string]*Player{},
		occupancy: map[world.Point]*Player{},
		away:      map[world.Point]int{},
		awayAt:    map[*Player]world.Point{},
	}
}

func (r *Repository) Save(p *Player) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.byID[p.ID] = p
	r.byToken[p.TokenHash] = p
	for _, h := range p.sessions {
		r.byToken[h] = p
	}
	if p.GoogleSub != "" {
		r.byGoogle[p.GoogleSub] = p
	}
	r.indexAway(p)
}

// indexAway 는 잠금을 잡은 채로 부른다. AI 플레이어는 나가면 같은 자리로 돌아오지 않으므로 세지 않는다.
func (r *Repository) indexAway(p *Player) {
	if old, ok := r.awayAt[p]; ok {
		delete(r.awayAt, p)
		if r.away[old]--; r.away[old] == 0 {
			delete(r.away, old)
		}
	}
	if !p.Online() && !p.Bot {
		pos := p.Position()
		r.awayAt[p] = pos
		r.away[pos]++
	}
}

// AwayAt 은 접속하지 않은 플레이어가 돌아올 칸인지다. 새 블록이나 재화는 되도록 여기에 놓지 않는다.
func (r *Repository) AwayAt(pt world.Point) bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.away[pt] > 0
}

func (r *Repository) ByGoogleSub(sub string) (*Player, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.byGoogle[sub]
	return p, ok
}

// LinkGoogle 은 구글 계정을 연결한다. 이미 쓰이는 계정인지는 부르는 쪽이 큐 안에서 먼저 확인한다.
func (r *Repository) LinkGoogle(p *Player, sub string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	p.GoogleSub = sub
	p.MarkDirty()
	r.byGoogle[sub] = p
}

// AddSession 은 새 기기의 토큰을 더한다.
func (r *Repository) AddSession(p *Player, hash string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	p.sessions = append(p.sessions, hash)
	for len(p.sessions) > maxSessions {
		delete(r.byToken, p.sessions[0])
		p.sessions = p.sessions[1:]
	}
	r.byToken[hash] = p
	p.MarkSessionsDirty()
}

// RevokeToken 은 토큰 하나를 못 쓰게 한다.
func (r *Repository) RevokeToken(p *Player, hash string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.byToken[hash] != p {
		return
	}
	delete(r.byToken, hash)
	if p.TokenHash == hash {
		// 칸을 비울 수 없어서 아무도 모르는 토큰으로 바꿔 둔다
		p.TokenHash = HashToken(NewToken())
		r.byToken[p.TokenHash] = p
		p.MarkDirty()
		return
	}
	p.sessions = slices.DeleteFunc(p.sessions, func(h string) bool { return h == hash })
	p.MarkSessionsDirty()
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

// People 은 접속 중인 사람이다. AI 플레이어는 뺀다.
func (r *Repository) People() []*Player {
	return slices.DeleteFunc(r.Online(), func(p *Player) bool { return p.Bot })
}

// Online 은 맵에 있는 모든 플레이어다. AI 플레이어도 들어 있다.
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
	r.indexAway(p)
}
