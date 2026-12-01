-- DUEL 1v1 Penalty — Phase 1 (file only, NOT executed in Phase 1)
-- Tables: duels / duel_kicks / duel_state_snapshots

CREATE TABLE IF NOT EXISTS duels (
  id SERIAL PRIMARY KEY,
  player_a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  player_b_id INTEGER NULL REFERENCES users(id) ON DELETE CASCADE,
  stake_tjs NUMERIC(12,2) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'created',
  invite_code VARCHAR(16) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  expires_at TIMESTAMP NOT NULL,
  winner_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  payout_paid BOOLEAN NOT NULL DEFAULT FALSE,
  commission_tjs NUMERIC(12,2) NULL,
  finished_at TIMESTAMP NULL,
  player_a_seen_at TIMESTAMP NULL,
  player_b_seen_at TIMESTAMP NULL
);

CREATE TABLE IF NOT EXISTS duel_kicks (
  id SERIAL PRIMARY KEY,
  duel_id INTEGER NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  round_num INTEGER NOT NULL,               -- 1..10 = обычные, 11+ = sudden death
  shooter_id INTEGER NOT NULL REFERENCES users(id),
  defender_id INTEGER NOT NULL REFERENCES users(id),
  aim_x FLOAT NOT NULL,
  aim_y FLOAT NOT NULL,
  power INTEGER NOT NULL,                    -- 1..5
  defender_dive_x FLOAT NOT NULL,
  defender_dive_y FLOAT NOT NULL,
  result VARCHAR(8) NOT NULL,                -- goal/saved/wide/over/post/bar
  decided_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT uq_duel_kick_round UNIQUE (duel_id, round_num)
);

CREATE TABLE IF NOT EXISTS duel_state_snapshots (
  id SERIAL PRIMARY KEY,
  duel_id INTEGER NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  round_num INTEGER NOT NULL,
  shooter_id INTEGER NOT NULL REFERENCES users(id),
  defender_id INTEGER NOT NULL REFERENCES users(id),
  shooter_aim_x FLOAT NULL,
  shooter_aim_y FLOAT NULL,
  shooter_power INTEGER NULL,
  shooter_submitted_at TIMESTAMP NULL,
  shooter_idem VARCHAR(64) NULL,
  defender_dive_x FLOAT NULL,
  defender_dive_y FLOAT NULL,
  defender_submitted_at TIMESTAMP NULL,
  defender_idem VARCHAR(64) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',  -- pending / resolved
  sudden_death BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  resolved_at TIMESTAMP NULL,
  CONSTRAINT uq_duel_state_round UNIQUE (duel_id, round_num)
);

CREATE INDEX IF NOT EXISTS idx_duels_player_a ON duels(player_a_id);
CREATE INDEX IF NOT EXISTS idx_duels_player_b ON duels(player_b_id);
CREATE INDEX IF NOT EXISTS idx_duels_winner ON duels(winner_id);
CREATE INDEX IF NOT EXISTS idx_duel_kicks_duel ON duel_kicks(duel_id, round_num);
CREATE INDEX IF NOT EXISTS idx_duel_kicks_shooter ON duel_kicks(shooter_id);
CREATE INDEX IF NOT EXISTS idx_duel_state_duel ON duel_state_snapshots(duel_id, round_num);
