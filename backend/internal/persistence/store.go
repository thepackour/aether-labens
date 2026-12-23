// Package persistence 는 게임 상태를 MySQL 에 저장하고 불러온다.
//
// 게임 상태는 메모리(단일 명령 큐)가 기준이고, 바뀐 부분만 주기적으로 DB 에 쓴다(write-behind).
// 큐 안에서는 바뀐 값의 사본만 빠르게 찍고, 실제 DB 쓰기는 큐 밖에서 해서 이동 처리를 막지 않는다.
package persistence

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

// 테이블은 Spring 버전(Flyway V1)과 같다. 이미 있으면 건드리지 않는다.
var schema = []string{
	`CREATE TABLE IF NOT EXISTS world_chunk (
		cx         INT          NOT NULL,
		cy         INT          NOT NULL,
		cells      BLOB         NOT NULL,
		updated_at TIMESTAMP(3) NOT NULL,
		PRIMARY KEY (cx, cy)
	)`,
	`CREATE TABLE IF NOT EXISTS player (
		id               CHAR(36)     NOT NULL,
		token_hash       CHAR(64)     NOT NULL,
		name             VARCHAR(16)  NOT NULL,
		color_index      INT          NOT NULL,
		x                INT          NOT NULL,
		y                INT          NOT NULL,
		crystals         INT          NOT NULL,
		color_moves_used INT          NOT NULL,
		color_moves_date DATE         NULL,
		created_at       TIMESTAMP(3) NOT NULL,
		updated_at       TIMESTAMP(3) NOT NULL,
		PRIMARY KEY (id),
		CONSTRAINT uk_player_token_hash UNIQUE (token_hash)
	)`,
	`CREATE TABLE IF NOT EXISTS crystal (
		x INT NOT NULL,
		y INT NOT NULL,
		PRIMARY KEY (x, y)
	)`,
}

type Store struct{ db *sql.DB }

func Open(dsn string) (*Store, error) {
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		return nil, err
	}
	// 쓰기는 주기 저장 한 곳뿐이라 커넥션이 많이 필요 없다
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(1)
	db.SetConnMaxIdleTime(5 * time.Minute)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, fmt.Errorf("DB 에 연결하지 못했습니다: %w", err)
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) Migrate(ctx context.Context) error {
	for _, stmt := range schema {
		if _, err := s.db.ExecContext(ctx, stmt); err != nil {
			return fmt.Errorf("테이블을 만들지 못했습니다: %w", err)
		}
	}
	return nil
}

type ChunkRow struct {
	CX, CY int
	Cells  []byte
}

type PlayerRow struct {
	ID, TokenHash, Name string
	ColorIndex, X, Y    int
	Crystals, Used      int
	Date                *time.Time
}

func PlayerRowOf(p *player.Player) PlayerRow {
	pos := p.Position()
	var date *time.Time
	if p.ColorMovesDate != nil {
		d := *p.ColorMovesDate
		date = &d
	}
	return PlayerRow{ID: p.ID, TokenHash: p.TokenHash, Name: p.Name, ColorIndex: p.ColorIndex,
		X: pos.X, Y: pos.Y, Crystals: p.Crystals, Used: p.ColorMovesUsed, Date: date}
}

func (s *Store) LoadChunks(ctx context.Context) ([]ChunkRow, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT cx, cy, cells FROM world_chunk`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ChunkRow
	for rows.Next() {
		var r ChunkRow
		if err := rows.Scan(&r.CX, &r.CY, &r.Cells); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) LoadPlayers(ctx context.Context) ([]*player.Player, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, token_hash, name, color_index, x, y, crystals,
		color_moves_used, color_moves_date FROM player`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*player.Player
	for rows.Next() {
		var r PlayerRow
		var date sql.NullTime
		if err := rows.Scan(&r.ID, &r.TokenHash, &r.Name, &r.ColorIndex, &r.X, &r.Y, &r.Crystals, &r.Used, &date); err != nil {
			return nil, err
		}
		if date.Valid {
			d := date.Time
			r.Date = &d
		}
		out = append(out, player.Restore(r.ID, r.TokenHash, r.Name, r.ColorIndex,
			world.Point{X: r.X, Y: r.Y}, r.Crystals, r.Used, r.Date))
	}
	return out, rows.Err()
}

func (s *Store) LoadCrystals(ctx context.Context) ([]world.Point, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT x, y FROM crystal`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []world.Point
	for rows.Next() {
		var p world.Point
		if err := rows.Scan(&p.X, &p.Y); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// Save 는 한 트랜잭션으로 쓴다. crystals 가 nil 이면 재화는 건드리지 않는다.
func (s *Store) Save(ctx context.Context, chunks []ChunkRow, players []PlayerRow, crystals []world.Point) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, c := range chunks {
		if _, err := tx.ExecContext(ctx, `INSERT INTO world_chunk (cx, cy, cells, updated_at)
			VALUES (?, ?, ?, CURRENT_TIMESTAMP(3))
			ON DUPLICATE KEY UPDATE cells = VALUES(cells), updated_at = VALUES(updated_at)`,
			c.CX, c.CY, c.Cells); err != nil {
			return err
		}
	}
	for _, p := range players {
		var date any
		if p.Date != nil {
			date = p.Date.Format(time.DateOnly)
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO player (id, token_hash, name, color_index, x, y, crystals,
				color_moves_used, color_moves_date, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
			ON DUPLICATE KEY UPDATE x = VALUES(x), y = VALUES(y), crystals = VALUES(crystals),
				color_moves_used = VALUES(color_moves_used), color_moves_date = VALUES(color_moves_date),
				updated_at = VALUES(updated_at)`,
			p.ID, p.TokenHash, p.Name, p.ColorIndex, p.X, p.Y, p.Crystals, p.Used, date); err != nil {
			return err
		}
	}
	if crystals != nil {
		if _, err := tx.ExecContext(ctx, `DELETE FROM crystal`); err != nil {
			return err
		}
		for start := 0; start < len(crystals); start += 500 {
			batch := crystals[start:min(start+500, len(crystals))]
			args := make([]any, 0, len(batch)*2)
			for _, p := range batch {
				args = append(args, p.X, p.Y)
			}
			q := `INSERT INTO crystal (x, y) VALUES ` + strings.TrimSuffix(strings.Repeat("(?, ?),", len(batch)), ",")
			if _, err := tx.ExecContext(ctx, q, args...); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}
