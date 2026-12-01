-- 🥊 Дуэль 1v1: создание, принятие, раунды, выплаты
CREATE TABLE IF NOT EXISTS duels (
  id INTEGER PRIMARY KEY,
  player_a_id INTEGER NOT NULL,
  player_b_id INTEGER NULL DEFAULT NULL,
  stake_tjs NUMERIC(12,2) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'created',
  invite_code VARCHAR(16) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  expires_at TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS duel_kicks (
  id INTEGER PRIMARY KEY,
  duel_id INTEGER NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  round_num INTEGER NOT NULL,
  shooter_id INTEGER NOT NULL,
  defender_id INTEGER NOT NULL,
  aim_x FLOAT NOT NULL,
  aim_y FLOAT NOT NULL,
  power INTEGER NOT NULL,
  defender_dive FLOAT NOT NULL,
  result VARCHAR(8) NOT NULL DEFAULT 'save',
  decided_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Индексы
CREATE INDEX IF NOT EXISTS idx_duels_invite_code ON duels(invite_code);
CREATE INDEX IF NOT EXISTS idx_duels_player_a ON duels(player_a_id);
CREATE INDEX IF NOT EXISTS idx_duels_player_b ON duels(player_b_id);
CREATE INDEX IF NOT EXISTS idx_duel_kicks_duel ON duel_kicks(duel_id, round_num);

-- Комиссия по умолчанию 10% при выплате (настраивается админом)
INSERT INTO app_settings (id, bonus_threshold_diram, bonus_percent) VALUES (2, 0, 10)
  ON CONFLICT (id) DO NOTHING;
