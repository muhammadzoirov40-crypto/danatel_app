-- Сурати сохтори пеш аз feature/admin-suppliers.
-- Манбаи хондан: backend/danatel.db бо URI mode=ro, санаи 2026-12-31.
-- Барои гирифтани dump-и пурра дар муҳити маҳаллӣ:
-- sqlite3 backend/danatel.db ".schema" > reports/admin-suppliers-schema-before.sql
-- Ин файл танҳо барои аудит аст; дар база иҷро карда нашавад.

CREATE TABLE games (
  id INTEGER NOT NULL PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name_tj VARCHAR(128) NOT NULL,
  name_ru VARCHAR(128) NOT NULL,
  name_en VARCHAR(128) NOT NULL,
  name_uz VARCHAR(128) NOT NULL,
  emoji VARCHAR(16) NOT NULL,
  currency_tj VARCHAR(32) NOT NULL,
  currency_ru VARCHAR(32) NOT NULL,
  currency_en VARCHAR(32) NOT NULL,
  currency_uz VARCHAR(32) NOT NULL,
  requires_player_id BOOLEAN NOT NULL,
  player_id_label_tj VARCHAR(64) NOT NULL,
  player_id_label_ru VARCHAR(64) NOT NULL,
  player_id_label_en VARCHAR(64) NOT NULL,
  player_id_label_uz VARCHAR(64) NOT NULL,
  image_url VARCHAR(512),
  is_active BOOLEAN NOT NULL,
  sort_order INTEGER NOT NULL,
  image_pad INTEGER NOT NULL,
  markup_percent NUMERIC(8, 2)
);

CREATE TABLE products (
  id INTEGER NOT NULL PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  name_tj VARCHAR(128) NOT NULL,
  name_ru VARCHAR(128) NOT NULL,
  name_en VARCHAR(128) NOT NULL,
  name_uz VARCHAR(128) NOT NULL,
  price_tjs NUMERIC(12, 2) NOT NULL,
  amount INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL,
  is_popular BOOLEAN NOT NULL,
  sort_order INTEGER NOT NULL,
  region VARCHAR(32) NOT NULL DEFAULT '',
  sku VARCHAR(64) NOT NULL DEFAULT '',
  cost_tjs NUMERIC(12, 2) NOT NULL DEFAULT 0,
  provider VARCHAR(24) NOT NULL DEFAULT '',
  ls_kind VARCHAR(16) NOT NULL DEFAULT '',
  alu_usd NUMERIC(12, 4),
  markup_percent NUMERIC(8, 2)
);

CREATE UNIQUE INDEX uq_products_game_sku ON products(game_id, sku) WHERE sku <> '';
CREATE INDEX ix_products_game_id ON products(game_id);

CREATE TABLE audit_logs (
  id INTEGER NOT NULL PRIMARY KEY,
  admin_id INTEGER,
  action VARCHAR(64) NOT NULL,
  entity VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64),
  details TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Ҷадвалҳои дигари snapshot: alu_settings, app_settings, auth_identities,
-- balance_requests, balance_transactions, bonus_settings_audit, bonus_tiers,
-- coin_transactions, daily_bonus_claims, duel_kicks, duel_state_snapshots,
-- duels, email_login_challenges, face_challenges, face_credentials, game_ids,
-- login_block_logs, markup_history, orders, penalty_rounds, reviews,
-- revoked_tokens, telegram_auth_replays, topup_bonus_freezes,
-- topup_bonus_grants, topup_bonus_settings, topup_bonus_tiers,
-- user_product_prices, user_traffic, user_traffic__serial_fix_old, users,
-- winter_settings. Нусхаи пурраи SQL бо фармони боло аз базаи танҳо-хонӣ гирифта мешавад.
