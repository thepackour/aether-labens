// Package app 은 도메인들을 엮어 서버 하나로 만든다.
package app

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"sync"

	"github.com/thepackour/aether-labens/backend/internal/auth"
	"github.com/thepackour/aether-labens/backend/internal/bot"
	"github.com/thepackour/aether-labens/backend/internal/config"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/event"
	"github.com/thepackour/aether-labens/backend/internal/httpapi"
	"github.com/thepackour/aether-labens/backend/internal/movement"
	"github.com/thepackour/aether-labens/backend/internal/persistence"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/shop"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

type App struct {
	Config      config.Config
	World       *world.World
	Queue       *world.Queue
	Broadcaster *realtime.Broadcaster
	Players     *player.Repository
	Crystals    *crystal.Field
	PlayerSvc   *player.Service
	CrystalSvc  *crystal.Service
	Movement    *movement.Service
	Shop        *shop.Service
	Events      *event.Service
	Bots        *bot.Service
	Store       *persistence.Store // DB_URL 이 없으면 nil (메모리만)
	Snapshotter *persistence.Snapshotter

	stop     chan struct{}
	stopOnce sync.Once
	wg       sync.WaitGroup
}

// New 는 DB 에 저장된 상태를 불러오고, 없는 청크는 시드로 만들고, 재화가 없으면 새로 뿌린다.
func New(ctx context.Context, cfg config.Config) (*App, error) {
	a := &App{Config: cfg, stop: make(chan struct{})}

	var savedChunks []persistence.ChunkRow
	var savedPlayers []*player.Player
	var savedCrystals []world.Point
	if cfg.DBURL != "" {
		dsn, err := persistence.DSN(cfg.DBURL, cfg.DBUsername, cfg.DBPassword)
		if err != nil {
			return nil, err
		}
		store, err := persistence.Open(dsn)
		if err != nil {
			return nil, err
		}
		a.Store = store
		if err := store.Migrate(ctx); err != nil {
			return nil, err
		}
		if savedChunks, err = store.LoadChunks(ctx); err != nil {
			return nil, fmt.Errorf("청크를 불러오지 못했습니다: %w", err)
		}
		if savedPlayers, err = store.LoadPlayers(ctx); err != nil {
			return nil, fmt.Errorf("플레이어를 불러오지 못했습니다: %w", err)
		}
		if savedCrystals, err = store.LoadCrystals(ctx); err != nil {
			return nil, fmt.Errorf("재화를 불러오지 못했습니다: %w", err)
		}
	} else {
		slog.Warn("DB_URL 이 없어 메모리에만 저장합니다. 서버를 다시 켜면 진행 상황이 사라집니다.")
	}

	a.World = world.Generate(cfg.WorldSeed, cfg.WidthChunks, cfg.HeightChunks)
	// 확장된 맵이면 저장된 크기까지 먼저 넓힌다. 내용은 아래에서 저장된 청크로 덮는다.
	for _, row := range savedChunks {
		for !a.World.HasChunk(row.CX, row.CY) {
			a.World.Expand(cfg.WorldSeed)
		}
	}
	loaded := 0
	for _, row := range savedChunks {
		c, err := world.LoadChunk(row.CX, row.CY, row.Cells)
		if err != nil {
			return nil, err
		}
		if err := a.World.PutChunk(c); err != nil {
			return nil, err
		}
		loaded++
	}
	slog.Info("맵을 준비했습니다", "width", a.World.WidthChunks(), "height", a.World.HeightChunks(),
		"fromDB", loaded, "generated", len(a.World.Chunks())-loaded)

	a.Queue = world.NewQueue()
	a.Broadcaster = realtime.NewBroadcaster()
	a.Players = player.NewRepository()
	a.Crystals = crystal.NewField()
	for _, p := range savedPlayers {
		a.Players.Save(p)
	}
	slog.Info("플레이어를 불러왔습니다", "count", len(savedPlayers))

	a.PlayerSvc = &player.Service{Players: a.Players, World: a.World, Crystals: a.Crystals, Queue: a.Queue,
		Broadcaster: a.Broadcaster, Location: cfg.Location, DailyMoves: cfg.DailyColorMoves,
		ViewRadius: cfg.ViewRadius}
	a.Events = &event.Service{World: a.World, Crystals: a.Crystals, Players: a.Players, PlayerSvc: a.PlayerSvc, Only: cfg.EventKind, Queue: a.Queue,
		Broadcaster: a.Broadcaster}
	a.CrystalSvc = &crystal.Service{Field: a.Crystals, World: a.World, Queue: a.Queue, Broadcaster: a.Broadcaster,
		Location: cfg.Location, PerCell: crystalsPerCell(cfg),
		Occupied: func(p world.Point) bool {
			_, ok := a.Players.OnlineAt(p)
			return ok || a.Players.AwayAt(p) || a.Events.Reserved(p)
		},
		People: func() []world.Point {
			var out []world.Point
			for _, p := range a.Players.People() {
				out = append(out, p.Position())
			}
			return out
		}}
	a.Movement = &movement.Service{World: a.World, Crystals: a.Crystals, Events: a.Events, Players: a.Players, PlayerSvc: a.PlayerSvc,
		Queue: a.Queue, Broadcaster: a.Broadcaster, ViewRadius: cfg.ViewRadius, DailyMoves: cfg.DailyColorMoves}

	a.Bots = &bot.Service{World: a.World, Players: a.Players, PlayerSvc: a.PlayerSvc, Movement: a.Movement, Events: a.Events,
		Queue: a.Queue, Broadcaster: a.Broadcaster, Max: cfg.Bots}
	a.Shop = &shop.Service{World: a.World, Crystals: a.Crystals, Events: a.Events, Players: a.Players, PlayerSvc: a.PlayerSvc,
		Queue: a.Queue, Broadcaster: a.Broadcaster, ViewRadius: cfg.ViewRadius,
		CrystalSvc: a.CrystalSvc, WorldSeed: cfg.WorldSeed,
		ExpansionNeedsGoogle: cfg.ExpansionNeedsGoogle && cfg.GoogleClientID != ""}

	if len(savedCrystals) == 0 {
		if err := a.CrystalSvc.Respawn(false); err != nil {
			return nil, err
		}
	} else {
		a.Crystals.Load(savedCrystals)
	}
	if err := a.Movement.EnsureGoals(); err != nil {
		return nil, err
	}

	if a.Store != nil {
		a.Snapshotter = &persistence.Snapshotter{Store: a.Store, World: a.World, Players: a.Players,
			Crystals: a.Crystals, Queue: a.Queue}
	}
	return a, nil
}

// crystalsPerCell 은 처음 크기의 맵(바깥벽 제외)에 하루 DailyCrystals 개가 놓이는 밀도다.
func crystalsPerCell(cfg config.Config) float64 {
	return float64(cfg.DailyCrystals) / float64((cfg.WidthChunks*world.ChunkSize-2)*(cfg.HeightChunks*world.ChunkSize-2))
}

func (a *App) refillCracked() {
	n, err := a.Movement.RefillCracked()
	if err != nil {
		slog.Error("금 간 블록을 채우지 못했습니다", "err", err)
		return
	}
	slog.Info("금 간 블록을 채웠습니다", "count", n)
}

// Start 는 주기 저장, 매일 금 간 블록 채우기와 재화 뿌리기, 낮 동안 재화 더 놓기, 구역 이벤트 진행, AI 플레이어를 시작한다.
func (a *App) Start() {
	a.wg.Add(1)
	go func() { defer a.wg.Done(); a.CrystalSvc.RunDaily(a.stop, a.refillCracked) }()
	a.wg.Add(1)
	go func() { defer a.wg.Done(); a.CrystalSvc.RunGrow(a.stop) }()
	a.wg.Add(1)
	go func() { defer a.wg.Done(); a.Events.Run(a.stop) }()
	if a.Config.Bots > 0 {
		a.wg.Add(1)
		go func() { defer a.wg.Done(); a.Bots.Run(a.stop) }()
	}
	if a.Snapshotter != nil {
		a.wg.Add(1)
		go func() { defer a.wg.Done(); a.Snapshotter.Run(a.Config.SnapshotInterval, a.stop) }()
	}
}

func (a *App) Handler() http.Handler {
	s := &httpapi.Server{World: a.World, Crystals: a.Crystals, Players: a.Players, PlayerSvc: a.PlayerSvc,
		Movement: a.Movement, Shop: a.Shop, Events: a.Events, Queue: a.Queue, Broadcaster: a.Broadcaster, ViewRadius: a.Config.ViewRadius,
		DailyMoves: a.Config.DailyColorMoves, AllowedOrigins: a.Config.AllowedOrigins}
	if a.Config.GoogleClientID != "" {
		s.GoogleClientID = a.Config.GoogleClientID
		s.Google = auth.NewGoogleVerifier(a.Config.GoogleClientID, a.Config.GoogleCertsURL)
	} else {
		slog.Warn("GOOGLE_CLIENT_ID 가 없어 구글 로그인을 끕니다. 게스트로만 플레이할 수 있습니다.")
	}
	return s.Handler()
}

// Close 는 백그라운드 작업을 멈추고 마지막으로 한 번 더 저장한다.
func (a *App) Close() {
	a.stopOnce.Do(func() {
		close(a.stop)
		a.wg.Wait()
		// 이벤트는 다시 켜면 사라지므로, 쓴 에너지나 건 횟수를 돌려주고 저장한다
		_ = a.Queue.Run(func() error { a.Events.Close(); return nil })
		if a.Snapshotter != nil {
			if n, err := a.Snapshotter.Flush(); err != nil {
				slog.Error("종료 전 저장 실패", "err", err)
			} else {
				slog.Info("종료 전 저장 완료", "rows", n)
			}
		}
		a.Queue.Close()
		if a.Store != nil {
			_ = a.Store.Close()
		}
	})
}
