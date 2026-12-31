package player

import (
	"errors"
	"math/rand/v2"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

const (
	playerColors  = 8
	MaxNameLength = 16
)

// Response 는 다른 플레이어에게 보이는 정보다.
type Response struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	ColorIndex int    `json:"colorIndex"`
	X          int    `json:"x"`
	Y          int    `json:"y"`
	Element    int    `json:"element"` // 원자 번호
	Electrons  int    `json:"electrons"`
	Look       Look   `json:"look"`
	Bot        bool   `json:"bot"` // AI 플레이어인지
}

// MyResponse 는 본인에게만 주는 정보다. Token 은 새로 발급할 때만 채운다.
type MyResponse struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	ColorIndex     int     `json:"colorIndex"`
	X              int     `json:"x"`
	Y              int     `json:"y"`
	Element        int     `json:"element"`
	Crystals       int     `json:"crystals"`
	ColorMovesLeft int     `json:"colorMovesLeft"`
	ColorMovesMax  int     `json:"colorMovesMax"`
	GoogleLinked   bool    `json:"googleLinked"`
	Electrons      int     `json:"electrons"`
	Look           Look    `json:"look"`
	ViewRadius     float64 `json:"viewRadius"` // 전자를 산 만큼 넓어진 카메라 반경
	// Energy 는 아직 쓰지 않은 에너지 개수, Glowing 은 자외선으로 빛나는 색상 블록이다.
	Energy   map[string]int `json:"energy"`
	Glowing  []world.Point  `json:"glowing"`
	XRayLeft int            `json:"xrayLeft"`
	// ThermalMs 는 열화상이 꺼질 때까지 남은 시간이다. 기기 시계가 달라도 맞게 남은 시간으로 준다.
	ThermalMs int64 `json:"thermalMs"`
	// NewAchievements 는 달성했지만 아직 화면에 알리지 않은 업적이다(달성한 순서).
	NewAchievements []string `json:"newAchievements"`
	// FusionCost 는 다음 핵융합에 드는 입자의 값, FusionPaid 는 그중 이미 산 입자의 값이다.
	FusionCost int     `json:"fusionCost"`
	FusionPaid int     `json:"fusionPaid"`
	Token      *string `json:"token"`
}

func ToResponse(p *Player) Response {
	pos := p.Position()
	return Response{ID: p.ID, Name: p.Name, ColorIndex: p.ColorIndex, X: pos.X, Y: pos.Y, Element: p.Element(),
		Electrons: p.Electrons(), Look: p.Look(), Bot: p.Bot}
}

type Service struct {
	Players     *Repository
	World       *world.World
	Crystals    *crystal.Field
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster
	Location    *time.Location
	DailyMoves  int
	ViewRadius  int
}

func (s *Service) Today() time.Time { return time.Now().In(s.Location) }

// ValidName 은 앞뒤 공백을 지운 이름이 1~16자인지 본다.
func ValidName(name string) (string, bool) {
	n := strings.TrimSpace(name)
	return n, n != "" && utf8.RuneCountInString(name) <= MaxNameLength
}

func (s *Service) Create(name string) (MyResponse, error) {
	token := NewToken()
	var out MyResponse
	err := s.Queue.Run(func() error {
		p := New(NewID(), HashToken(token), name, rand.IntN(playerColors), s.randomSpawn())
		s.Players.Save(p)
		out = s.ToMyResponse(p, &token)
		return nil
	})
	return out, err
}

func (s *Service) Authenticate(token string) (*Player, error) {
	if token == "" {
		return nil, apperr.New(apperr.Unauthorized)
	}
	p, ok := s.Players.ByTokenHash(HashToken(token))
	if !ok {
		return nil, apperr.New(apperr.Unauthorized)
	}
	return p, nil
}

// LinkGoogle 은 지금 플레이어(게스트)에 구글 계정을 연결한다. 진행도와 토큰은 그대로다.
func (s *Service) LinkGoogle(p *Player, sub string) (MyResponse, error) {
	var out MyResponse
	err := s.Queue.Run(func() error {
		if owner, ok := s.Players.ByGoogleSub(sub); ok && owner != p {
			return apperr.New(apperr.GoogleAccountInUse)
		}
		if p.GoogleSub != "" && p.GoogleSub != sub {
			return apperr.New(apperr.AlreadyLinked)
		}
		if p.GoogleSub == "" {
			s.Players.LinkGoogle(p, sub)
		}
		out = s.ToMyResponse(p, nil)
		return nil
	})
	return out, err
}

// LoginGoogle 은 구글 계정에 연결된 플레이어로 로그인해 새 토큰을 준다.
// 연결된 플레이어가 없으면 newName 으로 새로 만들고, newName 도 없으면 GOOGLE_ACCOUNT_NOT_FOUND 다.
func (s *Service) LoginGoogle(sub, newName string) (MyResponse, error) {
	token := NewToken()
	var out MyResponse
	err := s.Queue.Run(func() error {
		p, ok := s.Players.ByGoogleSub(sub)
		switch {
		case ok:
			s.Players.AddSession(p, HashToken(token))
		case newName == "":
			return apperr.New(apperr.GoogleAccountNotFound)
		default:
			p = New(NewID(), HashToken(token), newName, rand.IntN(playerColors), s.randomSpawn())
			p.GoogleSub = sub
			s.Players.Save(p)
		}
		out = s.ToMyResponse(p, &token)
		return nil
	})
	return out, err
}

// Logout 은 이 기기의 토큰만 못 쓰게 한다. 다른 기기는 그대로다.
func (s *Service) Logout(p *Player, token string) error {
	return s.Queue.Run(func() error {
		s.Players.RevokeToken(p, HashToken(token))
		return nil
	})
}

func (s *Service) Me(p *Player) (MyResponse, error) {
	var out MyResponse
	err := s.Queue.Run(func() error {
		out = s.ToMyResponse(p, nil)
		return nil
	})
	return out, err
}

// AchievementsResponse 의 Unlocked 는 업적 이름과 달성한 때다.
type AchievementsResponse struct {
	Unlocked  map[string]time.Time `json:"unlocked"`
	Collected int                  `json:"collected"`
	Energies  int                  `json:"energies"` // 한 번이라도 얻은 에너지의 종류 수
}

func (s *Service) Achievements(p *Player) (AchievementsResponse, error) {
	var out AchievementsResponse
	err := s.Queue.Run(func() error {
		a := p.Achievements()
		if a.Unlocked == nil {
			a.Unlocked = map[string]time.Time{}
		}
		out = AchievementsResponse{Unlocked: a.Unlocked, Collected: a.Collected, Energies: len(a.Energies)}
		return nil
	})
	return out, err
}

// SeeAchievements 는 화면에 알린 업적을 기록해, 다시 접속해도 또 알리지 않게 한다.
func (s *Service) SeeAchievements(p *Player, ids []string) error {
	return s.Queue.Run(func() error {
		p.SeeAchievements(ids)
		return nil
	})
}

// Connect 는 스트림이 열릴 때 부른다. 처음 접속이면 서 있던 칸이 막혔을 수 있어 가장 가까운 빈칸으로 옮긴다.
func (s *Service) Connect(p *Player) error {
	return s.Queue.Run(func() error {
		if !p.Connect() {
			return nil
		}
		previous := p.Position()
		if !s.canStand(previous) {
			p.MoveTo(s.nearestSpawn(previous))
		}
		s.joined(p, previous)
		return nil
	})
}

// Join 은 AI 플레이어를 at 에 나타나게 한다. 큐 안에서 부른다.
func (s *Service) Join(p *Player, at world.Point) {
	if !p.Connect() {
		return
	}
	previous := p.Position()
	p.MoveTo(at)
	s.joined(p, previous)
}

func (s *Service) joined(p *Player, previous world.Point) {
	s.Players.Reindex(p, &previous)
	s.Broadcaster.Publish(realtime.PlayerJoined, ToResponse(p), p.Position())
}

func (s *Service) Disconnect(p *Player) {
	s.Queue.Submit(func() { s.Leave(p) })
}

// Leave 는 연결 하나를 끊고, 마지막 연결이었으면 맵에서 지운다. 큐 안에서 부른다.
func (s *Service) Leave(p *Player) {
	if !p.Disconnect() {
		return
	}
	s.Players.Reindex(p, nil)
	s.Broadcaster.Publish(realtime.PlayerLeft, map[string]string{"id": p.ID}, p.Position())
}

// Featured 는 시작 화면 배경의 카메라가 근처를 돌 플레이어다. 접속 중인 사람 가운데 가장 최근에 움직인 사람을 고르고,
// 사람이 없으면 AI 플레이어를, 아무도 없으면 nil 을 돌려준다.
// 큐 안에서 부른다.
func (s *Service) Featured() *Response {
	var best *Player
	for _, p := range s.Players.Online() {
		if best == nil || best.Bot && !p.Bot || best.Bot == p.Bot && p.movedAt.After(best.movedAt) {
			best = p
		}
	}
	if best == nil {
		return nil
	}
	r := ToResponse(best)
	return &r
}

// Relocate 는 플레이어를 미끄러지지 않고 to 로 옮기고 알린다. 큐 안에서 부른다.
func (s *Service) Relocate(p *Player, to world.Point, collected []world.Point) {
	from := p.Position()
	p.MoveTo(to)
	s.Players.Reindex(p, &from)
	s.Broadcaster.Publish(realtime.PlayerTeleported, struct {
		Response
		From      world.Point   `json:"from"`
		Collected []world.Point `json:"collected"`
	}{ToResponse(p), from, collected}, from, to)
}

// ToMyResponse 는 큐 안에서 부른다.
func (s *Service) ToMyResponse(p *Player, token *string) MyResponse {
	pos := p.Position()
	items := p.Items()
	if items.Glowing == nil {
		items.Glowing = []world.Point{}
	}
	unseen := p.Achievements().Unseen
	if unseen == nil {
		unseen = []string{}
	}
	fusionPaid, fusionCost := p.FusionCost()
	return MyResponse{ID: p.ID, Name: p.Name, ColorIndex: p.ColorIndex, X: pos.X, Y: pos.Y, Element: p.Element(),
		Crystals: p.Crystals, ColorMovesLeft: p.ColorMovesLeft(s.Today(), s.DailyMoves),
		ColorMovesMax: p.ColorMovesLimit(s.DailyMoves), Electrons: items.Electrons, Look: items.Look, ViewRadius: p.ViewRadius(s.ViewRadius),
		Energy: items.Energy, Glowing: items.Glowing, XRayLeft: p.XRayLeft(s.Today()),
		NewAchievements: unseen, FusionCost: fusionCost, FusionPaid: fusionPaid,
		ThermalMs:    p.ThermalLeft(time.Now()).Milliseconds(),
		GoogleLinked: p.GoogleSub != "", Token: token}
}

// canStand 는 플레이어가 서 있을 수 있는 칸인지다. 색 칸 위에도 설 수 있다.
func (s *Service) canStand(pt world.Point) bool {
	if s.World.TypeAt(pt).Solid() || s.Crystals.Has(pt) {
		return false
	}
	_, taken := s.Players.OnlineAt(pt)
	return !taken
}

// isFree 는 아무것도 없는 칸인지다.
func (s *Service) isFree(pt world.Point) bool {
	return s.World.TypeAt(pt) == world.Empty && s.canStand(pt)
}

var errNoSpawn = errors.New("no free cell to spawn")

// nearestSpawn 은 pt 에서 가장 가까운 빈칸이다. 사방이 막혀 나올 수 없는 칸은 고르지 않는다.
func (s *Service) nearestSpawn(pt world.Point) world.Point {
	best, bestDist := world.Point{}, -1
	for y := range s.World.Height() {
		for x := range s.World.Width() {
			c := world.Point{X: x, Y: y}
			dist := (x-pt.X)*(x-pt.X) + (y-pt.Y)*(y-pt.Y)
			if (bestDist < 0 || dist < bestDist) && s.isFree(c) && s.hasExit(c) {
				best, bestDist = c, dist
			}
		}
	}
	if bestDist < 0 {
		return s.randomSpawn()
	}
	return best
}

func (s *Service) hasExit(pt world.Point) bool {
	for _, d := range []world.Point{{X: 1}, {X: -1}, {Y: 1}, {Y: -1}} {
		if !s.World.TypeAt(pt.Offset(d.X, d.Y)).Solid() {
			return true
		}
	}
	return false
}

// FreeCell 은 ok 를 만족하는 빈칸 하나를 무작위로 고른다. 찾지 못하면 false 다. 큐 안에서 부른다.
func (s *Service) FreeCell(ok func(world.Point) bool) (world.Point, bool) {
	for range 1000 {
		pt := world.Point{X: 1 + rand.IntN(s.World.Width()-2), Y: 1 + rand.IntN(s.World.Height()-2)}
		if s.isFree(pt) && ok(pt) {
			return pt, true
		}
	}
	return world.Point{}, false
}

func (s *Service) randomSpawn() world.Point {
	w, h := s.World.Width(), s.World.Height()
	for range 1_000_000 {
		pt := world.Point{X: 1 + rand.IntN(w-2), Y: 1 + rand.IntN(h-2)}
		if s.isFree(pt) {
			return pt
		}
	}
	panic(errNoSpawn)
}
