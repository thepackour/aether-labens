// Package apperr 는 API 가 돌려주는 오류 코드다. 코드·상태·메시지는 프론트와 맞춰 둔다.
package apperr

import "net/http"

type Code struct {
	Name    string
	Status  int
	Message string
}

var (
	InvalidInput          = Code{"INVALID_INPUT", http.StatusBadRequest, "잘못된 요청입니다."}
	Unauthorized          = Code{"UNAUTHORIZED", http.StatusUnauthorized, "플레이어 토큰이 없거나 올바르지 않습니다."}
	PlayerNotFound        = Code{"PLAYER_NOT_FOUND", http.StatusNotFound, "플레이어를 찾을 수 없습니다."}
	PlayerOffline         = Code{"PLAYER_OFFLINE", http.StatusConflict, "접속 중인 플레이어만 움직일 수 있습니다. 스트림에 먼저 연결하세요."}
	ChunkNotFound         = Code{"CHUNK_NOT_FOUND", http.StatusNotFound, "청크를 찾을 수 없습니다."}
	NotAColorBlock        = Code{"NOT_A_COLOR_BLOCK", http.StatusBadRequest, "에테르 클러스터가 아닙니다."}
	BlockOutOfView        = Code{"BLOCK_OUT_OF_VIEW", http.StatusBadRequest, "카메라 안에 보이는 에테르 클러스터만 움직일 수 있습니다."}
	DailyLimitReached     = Code{"DAILY_LIMIT_REACHED", http.StatusTooManyRequests, "오늘 에테르 클러스터 이동 횟수를 모두 썼습니다."}
	InvalidGoogleToken    = Code{"INVALID_GOOGLE_TOKEN", http.StatusBadRequest, "구글 로그인을 확인하지 못했어요. 다시 시도해 주세요."}
	GoogleAccountNotFound = Code{"GOOGLE_ACCOUNT_NOT_FOUND", http.StatusNotFound, "이 구글 계정에 저장된 진행도가 없어요."}
	GoogleAccountInUse    = Code{"GOOGLE_ACCOUNT_IN_USE", http.StatusConflict, "이 구글 계정에는 이미 다른 진행도가 저장돼 있어요."}
	AlreadyLinked         = Code{"ALREADY_LINKED", http.StatusConflict, "이미 다른 구글 계정에 저장된 진행도예요."}
	GoogleUnavailable     = Code{"GOOGLE_UNAVAILABLE", http.StatusServiceUnavailable, "지금은 구글 로그인을 쓸 수 없어요. 잠시 후 다시 시도해 주세요."}
	NotOnSale             = Code{"NOT_ON_SALE", http.StatusConflict, "아직 살 수 없는 상품이에요."}
	NotEnoughCrystals     = Code{"NOT_ENOUGH_CRYSTALS", http.StatusConflict, "에테르 결정이 모자라요."}
	ElectronLimit         = Code{"ELECTRON_LIMIT", http.StatusConflict, "지금 원소가 가질 수 있는 전자를 모두 가졌어요."}
	AlreadyFunded         = Code{"ALREADY_FUNDED", http.StatusConflict, "이번 확장에는 이미 보탰어요. 맵이 넓어지면 다시 살 수 있어요."}
	GoogleRequired        = Code{"GOOGLE_REQUIRED", http.StatusForbidden, "구글 계정을 연결하면 살 수 있어요."}
	FusionParticleLimit   = Code{"FUSION_PARTICLE_LIMIT", http.StatusConflict, "다음 핵융합에 필요한 만큼 모두 가졌어요."}
	FusionNotReady        = Code{"FUSION_NOT_READY", http.StatusConflict, "핵융합에 필요한 입자가 모자라요."}
	EnergyNotOwned        = Code{"ENERGY_NOT_OWNED", http.StatusConflict, "가진 에너지가 없어요."}
	MovesAlreadyFull      = Code{"MOVES_ALREADY_FULL", http.StatusConflict, "블록 이동 횟수가 이미 가득해요."}
	NoBlockNearby         = Code{"NO_BLOCK_NEARBY", http.StatusConflict, "주변에 에테르 클러스터가 없어요."}
	XRayLimit             = Code{"XRAY_LIMIT", http.StatusTooManyRequests, "X선 에너지는 하루에 2번만 쓸 수 있어요."}
	TargetOutOfView       = Code{"TARGET_OUT_OF_VIEW", http.StatusBadRequest, "너무 멀어요. 더 가까운 칸을 골라 주세요."}
	TargetBlocked         = Code{"TARGET_BLOCKED", http.StatusConflict, "막힌 칸이에요. 빈칸을 골라 주세요."}
	EventInProgress       = Code{"EVENT_IN_PROGRESS", http.StatusConflict, "이미 다른 이벤트가 열려 있어요. 끝난 뒤에 쓸 수 있어요."}
	EventNoXRay           = Code{"EVENT_NO_XRAY", http.StatusConflict, "이 이벤트에서는 순간이동할 수 없어요."}
	EventBlock            = Code{"EVENT_BLOCK", http.StatusConflict, "이벤트 구역의 블록은 참가자만 움직일 수 있어요."}
	BettingClosed         = Code{"BETTING_CLOSED", http.StatusConflict, "지금은 걸 수 없어요."}
	NotEnoughMoves        = Code{"NOT_ENOUGH_MOVES", http.StatusConflict, "남은 블록 이동 횟수보다 많이 걸 수 없어요."}
	EventFence            = Code{"EVENT_FENCE", http.StatusConflict, "이벤트가 끝날 때까지 구역 테두리를 넘을 수 없어요."}
	WorldBusy             = Code{"WORLD_BUSY", http.StatusServiceUnavailable, "서버가 바쁩니다. 잠시 후 다시 시도하세요."}
)

// Error 는 Code 를 오류로 쓸 때의 값이다.
type Error struct{ Code Code }

func (e *Error) Error() string { return e.Code.Name }

func New(c Code) error { return &Error{Code: c} }
