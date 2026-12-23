# Aether Labens

> *aether labens* — 라틴어로 "미끄러지는 에테르"

**Aether Labens**는 여러 플레이어가 하나의 거대한 맵을 함께 쓰는 실시간 슬라이딩 퍼즐 웹게임입니다.
플레이어는 방향만 고를 수 있고, 한번 움직이기 시작하면 무언가에 부딪힐 때까지 멈추지 않고 미끄러집니다.

무대는 우주처럼 보이지만 우리가 아는 우주는 아닌, 에테르로 가득 찬 **미지의 차원**입니다.
떠다니는 블록과 결정체 사이를 미끄러지며 길을 찾는 것이 이 게임의 전부이자 핵심입니다.

> 🚧 초기 버전을 개발 중입니다. 아래 내용 중 일부는 확정되지 않았고, 미정인 부분은 따로 표시해 두었습니다.

---

## 목차

- [게임 소개](#게임-소개)
- [핵심 규칙](#핵심-규칙)
- [캐릭터](#캐릭터)
- [블록](#블록)
- [재화와 아이템](#재화와-아이템)
- [공유 월드](#공유-월드)
- [맵 구조](#맵-구조)
- [실시간 동기화](#실시간-동기화)
- [기술 스택](#기술-스택)
- [개발 환경과 실행](#개발-환경과-실행)
- [CI/CD](#cicd)
- [후순위 기능](#후순위-기능)
- [로드맵](#로드맵)
- [배경](#배경)

---

## 게임 소개

보드게임 *리코셰 로봇(Ricochet Robots)* 의 "벽에 닿을 때까지 미끄러지는 이동"을 바탕으로 한 퍼즐 게임입니다.
리코셰 로봇이 한 판의 보드 위에서 최소 수를 겨루는 게임이라면, Aether Labens는 그 규칙을 **모두가 함께 쓰는 넓은 오픈 월드**로 옮겼습니다.
미끄러지는 이동감은 *TOTM(Tomb of the Mask)*, 여러 사람이 한 맵에 모이는 감각은 *Agar.io*, 매일 새로 열리는 과제는 *Wordle*식 데일리 챌린지에서 영향을 받았습니다.

- 모든 플레이어가 **같은 맵**에 있습니다. 다른 플레이어도 내 경로의 장애물이자 발판이 됩니다.
- 카메라는 **플레이어에 고정**되어 있어, 미끄러져 움직여야만 맵의 다른 곳을 볼 수 있습니다. 이동이 곧 탐험입니다.
- 누군가 블록을 부수거나 옮기면 그 변화가 **모든 플레이어에게 실시간으로** 보입니다.
- 한 번의 이동은 짧지만, 어디서 멈출지를 계산하는 것이 퍼즐입니다.

## 핵심 규칙

1. 플레이어는 상·하·좌·우 중 한 방향을 고릅니다. 이동 횟수에는 제한이 없습니다.
2. 고른 방향으로 **장애물에 부딪힐 때까지** 미끄러집니다. 중간에 멈출 수 없습니다.
3. 멈추는 조건은 다음과 같습니다.
   - 벽이나 블록에 부딪힘 → 바로 앞 칸에서 멈춤
   - 다른 플레이어에 부딪힘 → 그 플레이어 바로 앞 칸에서 멈춤
4. 이동 중 지나간 칸의 재화와 아이템은 획득합니다. 재화는 점수가 아닙니다.
5. **색상 블록을 같은 색 칸에 넣으면 점수가 오릅니다.**
6. 이동 결과는 서버가 계산합니다. 클라이언트는 방향만 보내고, 서버가 계산한 결과를 그대로 그립니다(서버 권한형).
7. 이동할 때는 전광석화처럼 지나간 자리에 흰색 트레일이 남습니다.

> 원안에 있던 "붙잡는" 칸(거미줄·물웅덩이)은 삭제했습니다. 플레이어는 벽·블록·다른 플레이어에 부딪혀야만 멈춥니다.

**미정**
- 색상 블록 이동 일일 횟수의 정확한 수치(초기 버전은 하루 10회)
- 플레이어끼리의 상호작용 규칙(밀기, 막기 등)
- 데일리 챌린지의 구체적인 형태

## 캐릭터

플레이어 캐릭터는 **원자**입니다. 수소로 시작해 점수가 경계에 닿을 때마다 원자 번호 순서대로 다음 원소로 업그레이드됩니다.
모습은 양성자(플레이어 색)와 중성자(회색)가 뭉친 원자핵입니다. 다른 플레이어의 원소도 그대로 보입니다.
전자는 기본 모습에 없고, 나중에 상점에서 특정 아이템을 사면 나오게 할 예정입니다.

업그레이드 경계는 매번 두 배로 늘어납니다. 원자 번호 `Z`(2 이상)가 되는 점수는 `5 × 2^(Z-2)` 입니다.

| 원소 | 수소 | 헬륨 | 리튬 | 베릴륨 | 붕소 | 탄소 | … | 네온 | … | 칼슘(마지막) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 점수 | 0 | 5 | 10 | 20 | 40 | 80 | … | 1,280 | … | 1,310,720 |

점수는 **색상 블록을 같은 색 칸에 넣을 때마다** 1점 오릅니다(`movement.PointsPerGoal`). 재화(에테르 결정)를 먹어도 점수는 오르지 않습니다.
경계와 원소 목록은 `frontend/src/game/atom.ts` 에 있습니다.

## 블록

테마는 **우주 / 미지의 차원**입니다. 블록은 충돌 동작 기준으로 나누고, 겉모양은 이 테마에 맞춥니다.

| 종류 | 동작 | 디자인 |
| --- | --- | --- |
| 빈칸 | 그대로 지나갑니다. | 검은색 또는 매우 어두운 보라색 배경 |
| 벽 | 부딪히면 앞 칸에서 멈춥니다. 2×1, 3×1 같은 긴 벽도 별도 종류 없이 벽에 포함됩니다. | 폴리곤·네온·테크 스타일. 이웃한 벽 칸끼리 하나로 합쳐져 보입니다. |
| 금 간 블록 | 적힌 숫자만큼 부딪히면 부서져 길이 열립니다. 부서질 때 재화나 아이템이 나올 수도 있습니다. | 글리치 스타일 |
| 색상 블록 | 플레이어가 움직일 수 있는 블록입니다. **카메라 안에 보이는 블록만** 움직일 수 있고, 움직일 때마다 일일 횟수가 차감됩니다. | 움직일 수 있는 블록이라는 게 한눈에 드러나는 디자인 |
| 색 칸 | 같은 색 블록이 미끄러지다 이 칸에 닿으면 안에 들어가고, 블록을 민 플레이어의 점수가 오릅니다. 플레이어는 그냥 지나갑니다. | 블록 색과 같은 모서리 테두리만 있는 빈 자리 |

색상 블록이 색 칸에 들어가면 둘 다 사라지고, 같은 색의 블록과 칸이 맵의 다른 곳에 하나씩 새로 생깁니다. 다른 색 칸은 덮어쓰지 않고 그 앞에서 멈춥니다.
색 칸은 90칸에 하나꼴이고, 서버가 켜질 때 모자라면 빈칸에 채웁니다(`backend/internal/movement/goal.go`).

긴 벽은 칸마다 벽으로 저장하고, 렌더링할 때 이웃한 벽 칸을 이어 그려서 하나의 덩어리처럼 보이게 합니다.

맵 뒤쪽의 작고 어두운 블록과 앞쪽의 크고 흐린 블록은 **장식**입니다. 충돌하지 않고 서버도 모르며, 클라이언트가 좌표만으로 배치해 깊이에 따라 다른 속도로 움직입니다(패럴랙스). 앞쪽 블록은 화면 가운데의 내 캐릭터 주변에서 사라집니다.
층별 깊이·색·흐림은 `frontend/src/game/ParallaxView.ts` 에 있습니다.
별 배경은 깊이가 다른 여러 층을 끝없이 이어 붙여 그립니다(`Starfield.ts`).

## 재화와 아이템

- **재화**: 매일 맵 곳곳에 랜덤으로 생성됩니다. 미끄러지며 그 칸을 지나가면 획득합니다.
- **아이템**: 획득한 뒤 소모해서 특수 효과를 냅니다. 금 간 블록을 부술 때 나올 수도 있습니다.

**미정**
- 재화의 생성량과 분포
- 아이템 목록과 효과

## 공유 월드

- 맵은 하나이고 모든 플레이어가 함께 씁니다.
- 한 플레이어의 행동(블록 파괴, 블록 이동, 재화·아이템 획득)은 같은 구역을 보고 있는 모든 플레이어 화면에 즉시 반영됩니다.
- 여러 사람이 같은 블록과 칸을 동시에 건드리기 때문에 **동시성 제어가 중요**합니다. 동시에 여러 이동 요청이 들어와도 결과가 엇갈리지 않도록, 서버는 이동을 **하나의 큐에서 순서대로** 처리합니다.
- 맵은 **유저가 늘어나거나 특정 조건을 달성하면 확장**됩니다.
- 초기 개발에서는 맵을 고정해서 쓰고, 맵 자동 생성과 확장은 이후 과제로 둡니다.

## 맵 구조

맵은 **32×32칸 크기의 청크** 단위로 나누어 저장하고 전송합니다. 맵 확장은 청크를 덧붙이는 방식으로 할 수 있습니다.

```
청크 하나 = 32 × 32 = 1024칸 = 1024바이트
인덱스    = y * 32 + x
```

각 칸은 **1바이트**입니다.

```
bit:  7 6 5 4 | 3 2 1 0
      종류      | 내부 값
     (4비트)    | (4비트)
```

- **블록 종류(상위 4비트)**: 빈칸, 벽, 금 간 블록, 색상 블록 등 동작이 다른 종류만 구분합니다.
- **내부 값(하위 4비트)**: 종류마다 뜻이 다릅니다.
  - 벽: 겉모양 번호
  - 금 간 블록: 남은 내구도(1~15)
  - 색상 블록, 색 칸: 색 번호

이렇게 하면 청크 하나가 1KB로 작아서 저장과 전송이 가볍고, 충돌 계산은 상위 4비트만 보면 됩니다.
종류가 16개를 넘거나 내부 값이 더 필요해지면 칸당 2바이트로 늘리는 방안을 검토합니다(현재는 보류).

블록 종류 번호의 정확한 배정과, 재화·아이템을 칸 데이터에 넣을지 별도로 둘지는 아직 확정하지 않았습니다.

## 실시간 동기화

- **클라이언트 → 서버**: 모든 요청은 HTTP(REST)로 보냅니다. 예: 이동 요청은 방향만 담아 보냅니다.
- **서버 → 클라이언트**: 맵 변화는 **SSE(Server-Sent Events)** 로 밀어 줍니다.
  - 클라이언트는 지금 보고 있는 주변 청크(최대 9개)를 구독합니다.
  - 이벤트 예시: 플레이어 이동, 블록 변경, 재화·아이템 생성, 재화·아이템 획득
  - 이벤트마다 증가하는 ID를 붙여, 연결이 끊겼다 다시 붙으면 놓친 이벤트부터 이어 받습니다. 너무 오래 끊겼으면 청크를 통째로 다시 받습니다.

브라우저에는 `EventSource`가 기본으로 있어서, 웹게임에서는 SSE를 별도 라이브러리 없이 쓸 수 있습니다.

## 기술 스택

**웹 게임으로 먼저 개발**하고, 여유가 되면 나중에 웹 코드를 **Capacitor**로 감싸 앱으로 출시합니다.

| 영역 | 선택 | 비고 |
| --- | --- | --- |
| 백엔드 | Go (표준 `net/http`) | 서버 권한형 이동 계산, 단일 이동 큐. 1GB 서버에서 메모리를 아끼려고 Spring Boot 에서 옮김 |
| 프론트엔드 | Vue | 게임 화면 밖의 UI(로그인, 상점, 메뉴 등) |
| 게임 화면 | PixiJS 같은 Canvas/WebGL 렌더러 | 타일 맵 렌더링, 미끄러짐 애니메이션, 네온·글리치 효과 |
| 실시간 | SSE | 서버 → 클라이언트 단방향으로 충분하다고 판단 |
| 앱 출시 | Capacitor | 웹 코드를 그대로 감싸는 방식 (React Native는 쓰지 않음) |
| DB | OCI MySQL HeatWave (Always Free) | 청크당 한 행, 칸 데이터는 1024바이트 BLOB. 로컬은 DB 없이 메모리만 써도 됨 |
| 배포 | Docker 이미지(GHCR) + docker compose, 공용 리버스 프록시(nginx + certbot) | https://aether-labens.sublumen.xyz |

## 개발 환경과 실행

```
aether-labens/
├── backend/    Go 1.27 (외부 의존성은 MySQL 드라이버 하나)
├── frontend/   Vue 3 + Vite + TypeScript + PixiJS 8
├── docker-compose.yml
└── .github/workflows/   CI(ci.yml), CD(cd.yml)
```

### 백엔드: 도메인형 구조

```
backend/
├── cmd/server        진입점. `server healthcheck` 는 컨테이너 상태 확인용
└── internal
    ├── world         맵·청크·칸 인코딩, 고정 맵 생성(DB 에 없는 청크만), 단일 명령 큐(Queue)
    ├── player        플레이어 생성·인증(토큰)·구글 계정 연결·접속 상태
    ├── auth          구글 ID 토큰 확인(서명·발급자·client ID·만료)
    ├── movement      미끄러짐 계산(Slide), 플레이어 이동, 색상 블록 이동
    ├── crystal       재화(에테르 결정) 위치, 매일 0시 재생성
    ├── realtime      SSE 이벤트 ID·재전송 버퍼·청크 주변 필터
    ├── persistence   MySQL 저장·불러오기, 주기 저장(Snapshotter)
    ├── httpapi       REST 핸들러, SSE 스트림, 인증·CORS·오류 응답
    ├── apperr        API 오류 코드
    ├── config        환경 변수
    └── app           위 도메인들을 엮어 서버 하나로 만든다
```

맵을 바꾸는 모든 명령은 `world.Queue` 한 고루틴에서 순서대로 처리됩니다.

**저장 방식(write-behind)**: 게임 중에는 메모리 상태가 기준이고, `Snapshotter` 가 3초마다 바뀐 청크·플레이어·재화만 DB 에 씁니다.
서버가 내려갈 때도 한 번 더 저장하고, 켜질 때 DB 에서 맵·플레이어·재화를 불러옵니다. 갑자기 죽으면 마지막 몇 초 변경은 잃을 수 있습니다.
테이블은 켜질 때 `CREATE TABLE IF NOT EXISTS` 로 만듭니다(Spring Boot 시절 Flyway 가 만든 테이블과 같은 구조라 그대로 이어 씁니다).
플레이어 토큰은 SHA-256 해시로만 저장합니다.

### API (초기 버전)

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/world` | 청크 크기, 맵 크기, 카메라 반경, 색상 블록 일일 횟수 |
| GET | `/api/world/chunks/{cx}/{cy}` | 청크 1024바이트(Base64), 재화, 그 청크의 플레이어, 스냅샷 시점 이벤트 ID |
| POST | `/api/players` | 닉네임으로 플레이어 생성, 토큰 발급 |
| GET | `/api/players/me` | 내 정보 (`Authorization: Bearer {token}`) |
| GET | `/api/auth/config` | 구글 버튼용 client ID (설정이 없으면 빈 값) |
| POST | `/api/auth/google/login` | `{ "credential", "name"? }` 구글 계정의 진행도로 로그인, 새 토큰 발급. 처음 온 계정은 `name` 이 있어야 새로 만든다 |
| POST | `/api/auth/google/link` | `{ "credential" }` 지금 게스트의 진행도를 구글 계정에 저장 |
| POST | `/api/auth/logout` | 이 기기의 토큰만 폐기 |
| POST | `/api/moves/player` | `{ "direction": "UP" }` 내 캐릭터 미끄러뜨리기 |
| POST | `/api/moves/block` | `{ "x", "y", "direction" }` 카메라 안 색상 블록 미끄러뜨리기 |
| GET | `/api/stream?token=` | SSE. `player-joined`, `player-left`, `player-moved`, `cell-changed`, `block-moved`, `block-scored`, `resync` |

칸 종류 번호(상위 4비트)는 빈칸 0, 벽 1, 금 간 블록 2, 색상 블록 3, 색 칸 4 로 정했습니다. 재화는 칸 데이터와 따로 둡니다.
색상 블록은 재화가 놓인 칸 앞에서도 멈추고, 금 간 블록에 부딪히면 플레이어와 똑같이 내구도를 깎습니다. 이미 붙어 있어 한 칸도 움직이지 못했을 때는 플레이어도 색상 블록도 내구도를 깎지 않습니다.

### 로그인: 게스트 먼저, 구글은 나중에

1. 닉네임만 넣으면 게스트로 바로 시작합니다. 게스트는 브라우저에 저장된 토큰으로만 이어 할 수 있습니다.
2. 헬륨이 되면 한 번 "진행도 저장하기"를 권하고, 화면 위 버튼으로는 언제든 저장할 수 있습니다. 게스트가 점수를 두고 나가려 할 때도 물어봅니다. 상점이 생기면 처음 쓸 때도 권합니다.
3. 구글로 로그인하면 쓰던 게스트에 계정이 연결되어 점수와 원소가 그대로 남습니다. 다른 기기에서는 시작 화면의 구글 버튼으로 불러옵니다(최근 로그인한 10대까지).
4. 연결하려는 구글 계정에 이미 다른 진행도가 있으면 합치지 않고, 그 진행도를 불러올지 묻습니다(불러오면 지금 게스트 진행도는 버립니다).

구글에서는 계정 고유 번호(`sub`)만 저장하고 이메일·이름은 저장하지 않습니다.
프론트는 [Google Identity Services](https://developers.google.com/identity/gsi/web/guides/overview) 버튼으로 ID 토큰을 받고, 백엔드가 구글 공개 키로 확인합니다. client secret 은 쓰지 않습니다.

켜려면 [Google Auth Platform → Clients](https://console.developers.google.com/auth/clients)에서 **Web application** 클라이언트를 만들고 Authorized JavaScript origins 에
`https://aether-labens.sublumen.xyz`, `http://localhost`, `http://localhost:5173` 을 넣은 뒤, client ID 를 저장소 Actions Variables 의 `GOOGLE_CLIENT_ID` 로 등록합니다.

### 로컬 실행

```bash
# 백엔드 (http://localhost:8080). DB_URL 을 비우면 메모리에만 저장한다
cd backend && go run ./cmd/server

# 테스트. MYSQL_TEST_DSN 을 주면 실제 MySQL 저장·불러오기까지 확인한다
cd backend && go test ./...
MYSQL_TEST_DSN='jdbc:mysql://127.0.0.1:3306/aether_test' MYSQL_TEST_USER=root MYSQL_TEST_PASSWORD=... go test ./...

# 프론트엔드 (http://localhost:5173, /api 는 8080 으로 프록시)
cd frontend && npm install && npm run dev
```

Docker 로 한 번에 띄우려면 루트에서 `docker compose up --build` 후 http://localhost:8000 으로 접속합니다.

### 설정(환경 변수)

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `GAME_WORLD_SEED` | `20261216` | 고정 맵 시드 |
| `GAME_WIDTH_CHUNKS` / `GAME_HEIGHT_CHUNKS` | `3` / `3` | 맵 크기(청크 수) |
| `GAME_DAILY_COLOR_MOVES` | `10` | 색상 블록 이동 일일 횟수 |
| `GAME_DAILY_CRYSTALS` | `150` | 매일 뿌리는 재화 수 |
| `GAME_ALLOWED_ORIGINS` | (없음) | 프론트를 다른 도메인에서 띄울 때 CORS 허용 주소 |
| `DB_URL` | (없음, 메모리만) | 예: `jdbc:mysql://10.0.1.23:3306/aether_labens`. `user:pass@tcp(host:3306)/db` 형식도 됨 |
| `DB_USERNAME` / `DB_PASSWORD` | (없음) | 서버에서는 HeatWave 게임용 계정 |
| `GOOGLE_CLIENT_ID` | (없음, 게스트만) | 구글 로그인용 OAuth 클라이언트 ID |
| `GAME_SNAPSHOT_INTERVAL_MS` | `3000` | 바뀐 상태를 DB 에 쓰는 주기 |
| `VITE_API_BASE` | (없음) | 프론트 빌드 시 API 주소. 비우면 같은 도메인의 `/api` |

## CI/CD

- **CI** (`ci.yml`): PR 마다 백엔드 vet·테스트(MySQL 서비스 컨테이너로 저장 테스트 포함)·빌드, 프론트 타입 검사·테스트·빌드.
- **CD** (`cd.yml`): `main` 에 머지되면 CI 를 다시 돌린 뒤, 백엔드·프론트 Docker 이미지를 GHCR(`ghcr.io/<owner>/aether-labens-backend`, `-frontend`)에 올리고, 서버에 SSH 로 접속해 `docker compose pull && up -d` 로 배포합니다.
- 프론트 이미지는 nginx 가 정적 파일을 서빙하고 `/api` 를 백엔드로 넘깁니다(SSE 는 버퍼링 끔).
- 서버 배포에 필요한 값(저장소 Secrets 또는 `production` environment Secrets). 없으면 배포 단계가 무엇이 빠졌는지 알려 주며 실패합니다.
  - Secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, (선택) `DEPLOY_PORT`
  - Variables: (선택) `DEPLOY_PATH`(기본 `~/sublumen/aether-labens`), `GOOGLE_CLIENT_ID`(없으면 구글 로그인 없이 배포)

### 서버 배포 (aether-labens.sublumen.xyz)

서버에는 공용 리버스 프록시(`~/sublumen/proxy`, nginx + certbot 컨테이너)가 이미 있고, 외부 Docker 네트워크 `web` 에 붙은 컨테이너를 이름으로 찾아갑니다.
CD 는 `~/sublumen/aether-labens` 에 compose 파일을 올리고 `docker-compose.yml` + `deploy/docker-compose.server.yml` 로 띄웁니다.
이때 프론트 컨테이너(`aether-labens-frontend`)만 `web` 에 붙고, 백엔드는 게임 전용 네트워크에만 있습니다.

처음 한 번만 프록시에 도메인을 추가합니다.

1. DNS 에 `aether-labens.sublumen.xyz` A 레코드를 서버 IP 로 추가합니다.
2. 인증서 발급용으로, `deploy/nginx/aether-labens.sublumen.xyz.conf` 에서 **첫 번째(80) server 블록만** `~/sublumen/proxy/nginx/conf.d/aether-labens.sublumen.xyz.conf` 로 넣고 reload 합니다.
   ```bash
   cd ~/sublumen/proxy
   docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload
   ```
3. 인증서를 받습니다.
   ```bash
   docker compose run --rm --entrypoint certbot certbot certonly --webroot -w /var/www/certbot \
     -d aether-labens.sublumen.xyz --agree-tos -m <이메일> --no-eff-email
   ```
4. conf 파일을 저장소의 전체 내용(HTTPS server 블록 포함)으로 바꾸고 다시 reload 합니다. 이후 갱신은 기존 certbot 컨테이너가 알아서 합니다.

### DB (서버): OCI MySQL HeatWave

서버 메모리(1GB)를 아끼려고 DB 는 같은 VCN 의 **OCI MySQL HeatWave**(Always Free)를 씁니다. 공인 IP 없이 VCN 안의 사설 IP 로만 접속됩니다.
게임 서버에서는 백엔드 128MB(`GOMEMLIMIT` 96MiB), 프론트 64MB 메모리 상한을 걸어 둡니다(`BACKEND_MEM_LIMIT`, `BACKEND_GOMEMLIMIT` 로 변경). 백엔드는 평소 수십 MB 만 씁니다.

처음 한 번만 준비합니다.

1. OCI 콘솔 → Databases → MySQL HeatWave → Create DB system (Always Free, 게임 서버와 같은 VCN 서브넷)
2. DB 서브넷 Security List / NSG 에 게임 서버 사설 IP 대역 → TCP 3306 Ingress 추가
3. 게임 서버에서 접속해 게임용 DB·계정 생성
   ```sql
   CREATE DATABASE aether_labens CHARACTER SET utf8mb4;
   CREATE USER 'aether'@'%' IDENTIFIED BY '<비밀번호>';
   GRANT ALL ON aether_labens.* TO 'aether'@'%';
   ```
4. 저장소 Secrets: `DB_URL`(`jdbc:mysql://<사설 IP>:3306/aether_labens`), `DB_USERNAME`, `DB_PASSWORD`

테이블은 백엔드가 켜질 때 만듭니다(이미 있으면 그대로 씁니다). 백업은 HeatWave 자동 백업을 씁니다.

## 후순위 기능

핵심 플레이가 완성된 뒤에 검토할 기능입니다.

- **상점·업적**: 카메라 줌아웃, 일일 횟수 회복·증가, 외형 꾸미기(구매하면 원자 둘레에 전자가 나타나는 아이템 포함)
- **이벤트**: 최적 경로 찾기, 일일 횟수 베팅, 재화 대량 생성, 협동 이벤트
- **학교 대항전**

## 로드맵

- [x] 기술 스택 결정
- [x] 테마와 블록 디자인 방향 결정
- [x] 블록 종류 번호와 칸 인코딩 확정
- [x] 고정 맵 하나로 혼자 미끄러지기 (이동 계산 + 렌더링, 플레이어 고정 카메라)
- [x] 서버 권한형 이동 API
- [x] SSE로 여러 플레이어 동시 접속
- [x] 금 간 블록, 색상 블록
- [x] 재화 (매일 0시 재생성)
- [x] 원자 캐릭터와 업그레이드
- [x] 게스트 시작과 구글 로그인
- [x] 점수 획득 규칙 (색상 블록을 같은 색 칸에 넣기)
- [ ] 아이템
- [x] DB 저장 (MySQL, 주기 저장)
- [ ] 배포 서버 연결
- [ ] 일일 횟수 규칙과 데일리 챌린지
- [ ] 맵 확장 / 자동 생성
- [ ] 상점·업적, 이벤트, 학교 대항전
- [ ] Capacitor로 앱 출시

## 배경

이 게임 규칙은 원래 팀 모바일 앱 프로젝트를 위해 기획했던 것입니다(당시 가제 *Puang's Christmess*).
팀 프로젝트의 규칙이 바뀌면서, 처음 기획한 원안 규칙을 개인 프로젝트인 웹게임으로 따로 이어서 만들고 있습니다.
