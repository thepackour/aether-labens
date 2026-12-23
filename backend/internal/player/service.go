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
	Score      int    `json:"score"`
}

// MyResponse 는 본인에게만 주는 정보다. Token 은 처음 만들 때만 채운다.
type MyResponse struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	ColorIndex     int     `json:"colorIndex"`
	X              int     `json:"x"`
	Y              int     `json:"y"`
	Score          int     `json:"score"`
	Crystals       int     `json:"crystals"`
	ColorMovesLeft int     `json:"colorMovesLeft"`
	Token          *string `json:"token"`
}

func ToResponse(p *Player) Response {
	pos := p.Position()
	return Response{ID: p.ID, Name: p.Name, ColorIndex: p.ColorIndex, X: pos.X, Y: pos.Y, Score: p.Score()}
}

type Service struct {
	Players     *Repository
	World       *world.World
	Crystals    *crystal.Field
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster
	Location    *time.Location
	DailyMoves  int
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

func (s *Service) Me(p *Player) (MyResponse, error) {
	var out MyResponse
	err := s.Queue.Run(func() error {
		out = s.ToMyResponse(p, nil)
		return nil
	})
	return out, err
}

// Connect 는 스트림이 열릴 때 부른다. 처음 접속이면 서 있던 칸이 막혔을 수 있어 빈칸으로 옮긴다.
func (s *Service) Connect(p *Player) error {
	return s.Queue.Run(func() error {
		if !p.Connect() {
			return nil
		}
		previous := p.Position()
		if !s.isFree(previous) {
			p.MoveTo(s.randomSpawn())
		}
		s.Players.Reindex(p, &previous)
		s.Broadcaster.Publish(realtime.PlayerJoined, ToResponse(p), p.Position())
		return nil
	})
}

func (s *Service) Disconnect(p *Player) {
	s.Queue.Submit(func() {
		if !p.Disconnect() {
			return
		}
		s.Players.Reindex(p, nil)
		s.Broadcaster.Publish(realtime.PlayerLeft, map[string]string{"id": p.ID}, p.Position())
	})
}

// ToMyResponse 는 큐 안에서 부른다.
func (s *Service) ToMyResponse(p *Player, token *string) MyResponse {
	pos := p.Position()
	return MyResponse{ID: p.ID, Name: p.Name, ColorIndex: p.ColorIndex, X: pos.X, Y: pos.Y, Score: p.Score(),
		Crystals: p.Crystals, ColorMovesLeft: p.ColorMovesLeft(s.Today(), s.DailyMoves), Token: token}
}

func (s *Service) isFree(pt world.Point) bool {
	if !s.World.InBounds(pt) || s.World.TypeAt(pt) != world.Empty || s.Crystals.Has(pt) {
		return false
	}
	_, taken := s.Players.OnlineAt(pt)
	return !taken
}

var errNoSpawn = errors.New("no free cell to spawn")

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
