-- 🎮 ID-ҳои бозӣ + никҳои снепшоти фармоишҳо (28.11.2026)
-- Источник: фармоишҳои иншофиии IDи воқеии корбарон.
--
-- Idempotent: CREATE IF NOT EXISTS ва ADD COLUMN IF NOT EXISTS (PostgreSQL).
-- Backfill: ҷадвали нав `game_ids` аз `orders` (user_id + game_id + player_id).

CREATE TABLE IF NOT EXISTS game_ids (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id VARCHAR(64) NOT NULL,
    nickname VARCHAR(64),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_game_ids_user_game_player UNIQUE (user_id, game_id, player_id)
);
CREATE INDEX IF NOT EXISTS ix_game_ids_user_id ON game_ids(user_id);
CREATE INDEX IF NOT EXISTS ix_game_ids_game_id ON game_ids(game_id);

ALTER TABLE game_ids ADD COLUMN IF NOT EXISTS nickname VARCHAR(64);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS player_nickname VARCHAR(64);

INSERT INTO game_ids (user_id, game_id, player_id, nickname, created_at, updated_at)
SELECT
    o.user_id,
    o.game_id,
    o.player_id,
    MAX(o.player_nickname),
    MIN(o.created_at),
    MAX(o.created_at)
FROM orders AS o
WHERE o.user_id IS NOT NULL
GROUP BY o.user_id, o.game_id, o.player_id
ON CONFLICT (user_id, game_id, player_id) DO NOTHING;
