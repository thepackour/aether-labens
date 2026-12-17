-- 청크 하나 = 한 행. 칸 데이터는 1024바이트(인덱스 = y * 32 + x).
CREATE TABLE world_chunk (
    cx         INT          NOT NULL,
    cy         INT          NOT NULL,
    cells      BLOB         NOT NULL,
    updated_at TIMESTAMP(3) NOT NULL,
    PRIMARY KEY (cx, cy)
);

CREATE TABLE player (
    id                CHAR(36)     NOT NULL PRIMARY KEY,
    token_hash        CHAR(64)     NOT NULL,
    name              VARCHAR(16)  NOT NULL,
    color_index       INT          NOT NULL,
    x                 INT          NOT NULL,
    y                 INT          NOT NULL,
    crystals          INT          NOT NULL DEFAULT 0,
    color_moves_used  INT          NOT NULL DEFAULT 0,
    color_moves_date  DATE         NULL,
    created_at        TIMESTAMP(3) NOT NULL,
    updated_at        TIMESTAMP(3) NOT NULL,
    CONSTRAINT uk_player_token_hash UNIQUE (token_hash)
);

-- 맵에 놓인 재화(에테르 결정). 매일 0시에 통째로 다시 뿌린다.
CREATE TABLE crystal (
    x INT NOT NULL,
    y INT NOT NULL,
    PRIMARY KEY (x, y)
);
