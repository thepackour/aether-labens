// Package apperr 는 API 가 돌려주는 오류 코드다. 코드·상태·메시지는 프론트와 맞춰 둔다.
package apperr

import "net/http"

type Code struct {
	Name    string
	Status  int
	Message string
}

var (
	InvalidInput      = Code{"INVALID_INPUT", http.StatusBadRequest, "잘못된 요청입니다."}
	Unauthorized      = Code{"UNAUTHORIZED", http.StatusUnauthorized, "플레이어 토큰이 없거나 올바르지 않습니다."}
	PlayerNotFound    = Code{"PLAYER_NOT_FOUND", http.StatusNotFound, "플레이어를 찾을 수 없습니다."}
	PlayerOffline     = Code{"PLAYER_OFFLINE", http.StatusConflict, "접속 중인 플레이어만 움직일 수 있습니다. 스트림에 먼저 연결하세요."}
	ChunkNotFound     = Code{"CHUNK_NOT_FOUND", http.StatusNotFound, "청크를 찾을 수 없습니다."}
	NotAColorBlock    = Code{"NOT_A_COLOR_BLOCK", http.StatusBadRequest, "색상 블록이 아닙니다."}
	BlockOutOfView    = Code{"BLOCK_OUT_OF_VIEW", http.StatusBadRequest, "카메라 안에 보이는 색상 블록만 움직일 수 있습니다."}
	DailyLimitReached = Code{"DAILY_LIMIT_REACHED", http.StatusTooManyRequests, "오늘 색상 블록 이동 횟수를 모두 썼습니다."}
	WorldBusy         = Code{"WORLD_BUSY", http.StatusServiceUnavailable, "서버가 바쁩니다. 잠시 후 다시 시도하세요."}
)

// Error 는 Code 를 오류로 쓸 때의 값이다.
type Error struct{ Code Code }

func (e *Error) Error() string { return e.Code.Name }

func New(c Code) error { return &Error{Code: c} }
