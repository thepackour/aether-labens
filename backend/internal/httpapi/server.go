// Package httpapi 는 REST API 와 SSE 스트림을 연다. 경로와 JSON 모양은 프론트와 맞춰 둔다.
package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/auth"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/event"
	"github.com/thepackour/aether-labens/backend/internal/movement"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/shop"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

const heartbeatInterval = 15 * time.Second

type Server struct {
	World          *world.World
	Crystals       *crystal.Field
	Players        *player.Repository
	PlayerSvc      *player.Service
	Movement       *movement.Service
	Shop           *shop.Service
	Events         *event.Service
	Queue          *world.Queue
	Broadcaster    *realtime.Broadcaster
	ViewRadius     int
	DailyMoves     int
	AllowedOrigins []string

	GoogleClientID string
	Google         *auth.GoogleVerifier // nil 이면 구글 로그인을 쓰지 않는다
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /actuator/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "UP"})
	})
	mux.HandleFunc("GET /api/world", s.worldInfo)
	mux.HandleFunc("GET /api/world/chunks/{cx}/{cy}", s.chunk)
	mux.HandleFunc("GET /api/event", s.zoneEvent)
	mux.HandleFunc("POST /api/event/bet", s.authed(s.bet))
	mux.HandleFunc("POST /api/players", s.createPlayer)
	mux.HandleFunc("GET /api/players/me", s.authed(s.me))
	mux.HandleFunc("GET /api/auth/config", s.authConfig)
	mux.HandleFunc("POST /api/auth/google/login", s.googleLogin)
	mux.HandleFunc("POST /api/auth/google/link", s.authed(s.googleLink))
	mux.HandleFunc("POST /api/auth/logout", s.authed(s.logout))
	mux.HandleFunc("POST /api/moves/player", s.authed(s.movePlayer))
	mux.HandleFunc("POST /api/moves/block", s.authed(s.moveBlock))
	mux.HandleFunc("GET /api/shop", s.authed(s.shopList))
	mux.HandleFunc("POST /api/shop/buy", s.authed(s.shopBuy))
	mux.HandleFunc("POST /api/fusion", s.authed(s.fuse))
	mux.HandleFunc("POST /api/items/use", s.authed(s.useItem))
	mux.HandleFunc("POST /api/look", s.authed(s.restyle))
	mux.HandleFunc("GET /api/achievements", s.authed(s.achievements))
	mux.HandleFunc("POST /api/achievements/seen", s.authed(s.seeAchievements))
	mux.HandleFunc("GET /api/ranking", s.authed(s.ranking))
	mux.HandleFunc("GET /api/stream", s.stream)
	mux.HandleFunc("GET /api/spectate", s.spectate)
	mux.HandleFunc("GET /api/featured", s.featured)
	mux.HandleFunc("GET /api/stream/watch", s.watch)
	return s.cors(recoverer(mux))
}

type worldInfo struct {
	ChunkSize       int `json:"chunkSize"`
	WidthChunks     int `json:"widthChunks"`
	HeightChunks    int `json:"heightChunks"`
	ViewRadius      int `json:"viewRadius"`
	DailyColorMoves int `json:"dailyColorMoves"`
}

func (s *Server) worldSnapshot() worldInfo {
	return worldInfo{world.ChunkSize, s.World.WidthChunks(), s.World.HeightChunks(), s.ViewRadius, s.DailyMoves}
}

func (s *Server) worldInfo(w http.ResponseWriter, r *http.Request) {
	var out worldInfo
	// 맵은 게임 중에 넓어질 수 있어 크기도 큐 안에서 읽는다
	err := s.Queue.Run(func() error {
		out = s.worldSnapshot()
		return nil
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

type chunkResponse struct {
	CX          int               `json:"cx"`
	CY          int               `json:"cy"`
	Cells       string            `json:"cells"`
	Crystals    []world.Point     `json:"crystals"`
	Players     []player.Response `json:"players"`
	LastEventID int64             `json:"lastEventId"`
}

// chunkSnapshot 은 큐 안에서 부른다.
func (s *Server) chunkSnapshot(cx, cy int) chunkResponse {
	players := []player.Response{}
	for _, p := range s.Players.Online() {
		if pos := p.Position(); pos.ChunkX() == cx && pos.ChunkY() == cy {
			players = append(players, player.ToResponse(p))
		}
	}
	return chunkResponse{CX: cx, CY: cy,
		Cells:       base64.StdEncoding.EncodeToString(s.World.Chunk(cx, cy).Bytes()),
		Crystals:    s.Crystals.InChunk(cx, cy),
		Players:     players,
		LastEventID: s.Broadcaster.LastEventID()}
}

// chunk 는 큐 안에서 찍은 청크 스냅샷이다. 함께 주는 lastEventId 이후의 이벤트만 적용하면 된다.
func (s *Server) chunk(w http.ResponseWriter, r *http.Request) {
	cx, err1 := strconv.Atoi(r.PathValue("cx"))
	cy, err2 := strconv.Atoi(r.PathValue("cy"))
	if err1 != nil || err2 != nil {
		writeError(w, apperr.New(apperr.InvalidInput))
		return
	}
	var out chunkResponse
	err := s.Queue.Run(func() error {
		if !s.World.HasChunk(cx, cy) {
			return apperr.New(apperr.ChunkNotFound)
		}
		out = s.chunkSnapshot(cx, cy)
		return nil
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// zoneEvent 는 지금 열린 구역 이벤트다. 없으면 event 가 null 이다.
func (s *Server) zoneEvent(w http.ResponseWriter, r *http.Request) {
	state, lastEventID, err := s.Events.Current()
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Event       *event.State `json:"event"`
		LastEventID int64        `json:"lastEventId"`
	}{state, lastEventID})
}

func (s *Server) bet(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var req struct {
		Stake    int `json:"stake"`
		Crystals int `json:"crystals"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if err := s.Events.Bet(p, req.Stake, req.Crystals); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, req)
}

func (s *Server) createPlayer(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	name, ok := player.ValidName(req.Name)
	if !ok {
		writeError(w, apperr.New(apperr.InvalidInput))
		return
	}
	out, err := s.PlayerSvc.Create(name)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, out)
}

func (s *Server) me(w http.ResponseWriter, r *http.Request, p *player.Player) {
	out, err := s.PlayerSvc.Me(p)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) movePlayer(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var req struct {
		Direction string `json:"direction"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	d, ok := movement.ParseDirection(req.Direction)
	if !ok {
		writeError(w, apperr.New(apperr.InvalidInput))
		return
	}
	out, err := s.Movement.MovePlayer(p, d)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) moveBlock(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var req struct {
		X         int     `json:"x"`
		Y         int     `json:"y"`
		Direction string  `json:"direction"`
		Aspect    float64 `json:"aspect"` // 화면의 가로/세로 비율
	}
	if !readJSON(w, r, &req) {
		return
	}
	d, ok := movement.ParseDirection(req.Direction)
	if !ok {
		writeError(w, apperr.New(apperr.InvalidInput))
		return
	}
	out, err := s.Movement.MoveBlockOnScreen(p, world.Point{X: req.X, Y: req.Y}, d, req.Aspect)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// stream 은 서버 → 클라이언트 실시간 스트림(SSE)이다.
// EventSource 는 헤더를 못 붙이므로 토큰은 쿼리로 받는다. 다시 연결하면 Last-Event-ID 로 이어 받는다.
func (s *Server) stream(w http.ResponseWriter, r *http.Request) {
	p, err := s.PlayerSvc.Authenticate(r.URL.Query().Get("token"))
	if err != nil {
		writeError(w, err)
		return
	}
	lastEventID, ok := resumeFrom(w, r)
	if !ok {
		return
	}
	// 접속 처리를 먼저 끝내야, 연결이 곧바로 끊겨도 접속 수가 꼬이지 않는다.
	if err := s.PlayerSvc.Connect(p); err != nil {
		writeError(w, err)
		return
	}
	defer s.PlayerSvc.Disconnect(p)
	s.serveEvents(w, r, p.Position, lastEventID)
}

type spectateResponse struct {
	World       worldInfo        `json:"world"`
	Player      *player.Response `json:"player"` // featured 와 같다
	At          world.Point      `json:"at"`     // 카메라가 출발할 칸
	Chunks      []chunkResponse  `json:"chunks"` // at 주변 3x3
	Event       *event.State     `json:"event"`
	LastEventID int64            `json:"lastEventId"`
}

// spectate 는 시작 화면 배경을 그리는 데 필요한 것을 한 번에 준다. 요청을 여러 번 주고받지 않게 해서 배경을 빨리 띄운다.
// 모두 한 시점의 상태라, lastEventId 부터 /api/stream/watch 를 이어 받으면 된다.
func (s *Server) spectate(w http.ResponseWriter, r *http.Request) {
	var out spectateResponse
	err := s.Queue.Run(func() error {
		out = spectateResponse{World: s.worldSnapshot(), Player: s.PlayerSvc.Featured(), Event: s.Events.Snapshot(),
			At:          world.Point{X: s.World.Width() / 2, Y: s.World.Height() / 2},
			LastEventID: s.Broadcaster.LastEventID()}
		if out.Player != nil {
			out.At = world.Point{X: out.Player.X, Y: out.Player.Y}
		}
		for cy := out.At.ChunkY() - 1; cy <= out.At.ChunkY()+1; cy++ {
			for cx := out.At.ChunkX() - 1; cx <= out.At.ChunkX()+1; cx++ {
				if s.World.HasChunk(cx, cy) {
					out.Chunks = append(out.Chunks, s.chunkSnapshot(cx, cy))
				}
			}
		}
		return nil
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// featured 는 시작 화면 배경의 카메라가 근처를 돌 플레이어다. 접속한 사람이 없으면 player 가 null 이다.
func (s *Server) featured(w http.ResponseWriter, r *http.Request) {
	var p *player.Response
	err := s.Queue.Run(func() error {
		p = s.PlayerSvc.Featured()
		return nil
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]*player.Response{"player": p})
}

// watch 는 로그인하지 않고 청크 (cx, cy) 주변을 구경하는 스트림이다. 맵에 나타나지 않고 아무것도 바꾸지 못한다.
func (s *Server) watch(w http.ResponseWriter, r *http.Request) {
	cx, err1 := strconv.Atoi(r.URL.Query().Get("cx"))
	cy, err2 := strconv.Atoi(r.URL.Query().Get("cy"))
	if err1 != nil || err2 != nil {
		writeError(w, apperr.New(apperr.InvalidInput))
		return
	}
	lastEventID, ok := resumeFrom(w, r)
	if !ok {
		return
	}
	err := s.Queue.Run(func() error {
		if !s.World.HasChunk(cx, cy) {
			return apperr.New(apperr.ChunkNotFound)
		}
		return nil
	})
	if err != nil {
		writeError(w, err)
		return
	}
	at := world.Point{X: cx * world.ChunkSize, Y: cy * world.ChunkSize}
	s.serveEvents(w, r, func() world.Point { return at }, lastEventID)
}

// resumeFrom 은 다시 연결한 브라우저가 마지막으로 받은 이벤트 ID 다. 처음 연결이면 nil 이다.
func resumeFrom(w http.ResponseWriter, r *http.Request) (*int64, bool) {
	resume := r.Header.Get("Last-Event-ID")
	if resume == "" {
		resume = r.URL.Query().Get("lastEventId")
	}
	if resume == "" {
		return nil, true
	}
	v, err := strconv.ParseInt(strings.TrimSpace(resume), 10, 64)
	if err != nil {
		writeError(w, apperr.New(apperr.InvalidInput))
		return nil, false
	}
	return &v, true
}

// serveEvents 는 연결이 끊길 때까지 around 주변의 이벤트를 흘려보낸다.
func (s *Server) serveEvents(w http.ResponseWriter, r *http.Request, around func() world.Point, lastEventID *int64) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	sub := s.Broadcaster.Subscribe(around, lastEventID)
	defer s.Broadcaster.Unsubscribe(sub)

	// 쓰기 제한 시간이 없는 연결이라 서버의 WriteTimeout 을 풀어 둔다.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	heartbeat := time.NewTicker(heartbeatInterval)
	defer heartbeat.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-heartbeat.C:
			if _, err := io.WriteString(w, ":ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		case m, ok := <-sub.C():
			if !ok {
				return // 너무 밀려서 끊겼다. 브라우저가 다시 붙는다.
			}
			if _, err := io.WriteString(w, "id:"+strconv.FormatInt(m.ID, 10)+"\nevent:"+m.Type+"\ndata:"+string(m.Data)+"\n\n"); err != nil {
				return
			}
			// 한꺼번에 쌓인 이벤트는 모아서 내보낸다
			if len(sub.C()) == 0 {
				flusher.Flush()
			}
		}
	}
}

// bearerToken 은 Authorization 헤더의 토큰이다. 없으면 빈 문자열이다.
func bearerToken(r *http.Request) string {
	token, found := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !found {
		return ""
	}
	return strings.TrimSpace(token)
}

func (s *Server) authed(next func(http.ResponseWriter, *http.Request, *player.Player)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		p, err := s.PlayerSvc.Authenticate(bearerToken(r))
		if err != nil {
			writeError(w, err)
			return
		}
		next(w, r, p)
	}
}

// cors 는 프론트를 다른 도메인에서 띄울 때만 쓴다(GAME_ALLOWED_ORIGINS).
func (s *Server) cors(next http.Handler) http.Handler {
	if len(s.AllowedOrigins) == 0 {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && strings.HasPrefix(r.URL.Path, "/api/") && slices.Contains(s.AllowedOrigins, origin) {
			h := w.Header()
			h.Set("Access-Control-Allow-Origin", origin)
			h.Add("Vary", "Origin")
			if r.Method == http.MethodOptions {
				h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
				if req := r.Header.Get("Access-Control-Request-Headers"); req != "" {
					h.Set("Access-Control-Allow-Headers", req)
				}
				h.Set("Access-Control-Max-Age", "1800")
				w.WriteHeader(http.StatusOK)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				slog.Error("요청 처리 중 패닉", "path", r.URL.Path, "panic", v)
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

type errorResponse struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func writeError(w http.ResponseWriter, err error) {
	var ae *apperr.Error
	switch {
	case errors.As(err, &ae):
		writeJSON(w, ae.Code.Status, errorResponse{ae.Code.Name, ae.Code.Message})
	case errors.Is(err, world.ErrBusy):
		c := apperr.WorldBusy
		writeJSON(w, c.Status, errorResponse{c.Name, c.Message})
	default:
		slog.Error("요청 처리 실패", "err", err)
		writeJSON(w, http.StatusInternalServerError, errorResponse{"INTERNAL_ERROR", "서버 오류가 났습니다."})
	}
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeError(w, apperr.New(apperr.InvalidInput))
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
