// Package player 는 플레이어 생성·인증·접속 상태를 맡는다.
package player

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"slices"
	"sync/atomic"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/world"
)

// Player 는 명령 큐 안에서만 바꾼다. 위치는 SSE 필터가 다른 고루틴에서 읽으므로 atomic 으로 둔다.
type Player struct {
	ID         string
	TokenHash  string // 처음 만들 때 준 토큰. 원문은 저장하지 않고 SHA-256 해시만 둔다
	Name       string
	ColorIndex int
	Bot        bool // 서버가 움직이는 AI 플레이어(internal/bot). 사람 수에 세지 않고 저장하지 않는다

	position       atomic.Pointer[world.Point]
	Crystals       int
	score          int
	ColorMovesUsed int
	ColorMovesDate *time.Time // 날짜만 쓴다(게임 시간대 기준)
	items          Items
	achievements   Achievements
	goalTimes      []time.Time // 최근에 색 칸에 넣은 때
	element        int         // 원자 번호. 0 이면 수소다
	connections    int
	movedAt        time.Time // 마지막으로 자리를 옮긴 때. 저장하지 않는다
	dirty          bool

	// GoogleSub 는 연결한 구글 계정의 고유 번호다. 비어 있으면 게스트다.
	GoogleSub string
	// sessions 는 구글 로그인으로 받은 토큰 해시들이다(오래된 것부터). 기기마다 하나씩 생긴다.
	sessions      []string
	sessionsDirty bool
}

// maxSessions 를 넘으면 가장 오래된 기기부터 로그아웃된다.
const maxSessions = 10

func New(id, tokenHash, name string, colorIndex int, pos world.Point) *Player {
	p := &Player{ID: id, TokenHash: tokenHash, Name: name, ColorIndex: colorIndex, dirty: true}
	p.achievements.Rewarded = true
	p.position.Store(&pos)
	return p
}

// NewBot 은 원소가 정해진 AI 플레이어다. 토큰이 없고, Repository 에 Save 하지 않아 DB 에도 남지 않는다.
func NewBot(name string, colorIndex, element int) *Player {
	p := New(NewID(), "", name, colorIndex, world.Point{})
	p.Bot, p.element = true, element
	return p
}

// Restore 는 DB 에서 불러올 때 쓴다. 저장할 변경으로 치지 않는다.
func Restore(id, tokenHash, name string, colorIndex int, pos world.Point, crystals, score, used int, date *time.Time) *Player {
	p := &Player{ID: id, TokenHash: tokenHash, Name: name, ColorIndex: colorIndex,
		Crystals: crystals, score: score, ColorMovesUsed: used, ColorMovesDate: date}
	p.position.Store(&pos)
	return p
}

func (p *Player) Position() world.Point { return *p.position.Load() }

func (p *Player) MoveTo(pos world.Point) {
	if pos != p.Position() {
		p.position.Store(&pos)
		p.movedAt = time.Now()
		p.dirty = true
	}
}

// Score 는 다음 원소로 핵융합하는 데 필요한 점수다. 색상 블록을 같은 색 칸에 넣거나 업적을 달성하면 오른다.
func (p *Player) Score() int { return p.score }

func (p *Player) AddScore(n int) {
	if n != 0 {
		p.score += n
		p.dirty = true
	}
}

func (p *Player) AddCrystals(n int) {
	if n != 0 {
		p.Crystals += n
		p.dirty = true
	}
}

func (p *Player) Online() bool { return p.connections > 0 }

// Connect 는 이번 연결로 처음 접속 상태가 되었는지 돌려준다.
func (p *Player) Connect() bool {
	p.connections++
	return p.connections == 1
}

// Disconnect 는 이번 해제로 접속이 완전히 끊겼는지 돌려준다.
func (p *Player) Disconnect() bool {
	if p.connections == 0 {
		return false
	}
	p.connections--
	return p.connections == 0
}

func sameDay(a *time.Time, b time.Time) bool {
	if a == nil {
		return false
	}
	ay, am, ad := a.Date()
	by, bm, bd := b.Date()
	return ay == by && am == bm && ad == bd
}

// ColorMovesLimit 은 하루 색상 블록 이동 횟수다. 감마선으로 늘린 만큼 기본값 base 보다 많다.
func (p *Player) ColorMovesLimit(base int) int { return base + p.items.ExtraMoves }

// ColorMovesLeft 는 오늘 남은 색상 블록 이동 횟수다. 날짜가 바뀌면 다시 채워진다.
func (p *Player) ColorMovesLeft(today time.Time, base int) int {
	limit := p.ColorMovesLimit(base)
	if !sameDay(p.ColorMovesDate, today) {
		return limit
	}
	return max(0, limit-p.ColorMovesUsed)
}

func (p *Player) UseColorMove(today time.Time) {
	if !sameDay(p.ColorMovesDate, today) {
		d := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
		p.ColorMovesDate = &d
		p.ColorMovesUsed = 0
	}
	p.ColorMovesUsed++
	p.dirty = true
}

// AddColorMoves 는 오늘 남은 횟수를 n 만큼 늘리거나(양수) 줄인다(음수). 베팅으로 딴 횟수는 하루 최대치를 넘을 수 있다.
func (p *Player) AddColorMoves(today time.Time, n int) {
	p.UseColorMove(today)
	p.ColorMovesUsed -= n + 1
}

func (p *Player) TakeDirty() bool {
	was := p.dirty
	p.dirty = false
	return was
}

func (p *Player) MarkDirty() { p.dirty = true }

func (p *Player) Sessions() []string { return slices.Clone(p.sessions) }

// RestoreAccount 는 DB 에서 불러올 때 쓴다.
func (p *Player) RestoreAccount(googleSub string, sessions []string) {
	p.GoogleSub, p.sessions = googleSub, sessions
}

// TakeSessionsDirty 는 로그인 토큰 목록을 다시 저장해야 하는지 돌려준다. 이동할 때마다 쓰지 않으려고 따로 둔다.
func (p *Player) TakeSessionsDirty() bool {
	was := p.sessionsDirty
	p.sessionsDirty = false
	return was
}

func (p *Player) MarkSessionsDirty() { p.sessionsDirty, p.dirty = true, true }

func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func NewToken() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func NewID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b)
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:]
}
