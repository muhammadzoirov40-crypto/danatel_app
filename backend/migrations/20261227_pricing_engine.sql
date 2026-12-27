-- Pricing engine (apply only after review, never automatically on production).
CREATE TABLE IF NOT EXISTS pricing_rules (
  id INTEGER PRIMARY KEY,
  provider VARCHAR(32), game_id INTEGER REFERENCES games(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
  purchase_currency VARCHAR(8) NOT NULL DEFAULT 'TJS',
  exchange_rate NUMERIC(14,6), exchange_rate_source VARCHAR(32) NOT NULL DEFAULT 'manual',
  markup_percent NUMERIC(8,2) NOT NULL DEFAULT 0,
  markup_fixed_tjs NUMERIC(12,2) NOT NULL DEFAULT 0,
  rounding_step VARCHAR(8) NOT NULL DEFAULT '0.01',
  rounding_mode VARCHAR(12) NOT NULL DEFAULT 'nearest',
  min_price_tjs NUMERIC(12,2), min_margin_percent NUMERIC(8,2),
  manual_price_tjs NUMERIC(12,2), manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  auto_mode VARCHAR(16) NOT NULL DEFAULT 'off', schedule_minutes INTEGER NOT NULL DEFAULT 60,
  change_threshold_percent NUMERIC(8,2) NOT NULL DEFAULT 20,
  daily_apply_limit INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER, created_at TIMESTAMP DEFAULT now(), updated_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_pricing_rules_provider ON pricing_rules(provider);
CREATE INDEX IF NOT EXISTS ix_pricing_rules_game_id ON pricing_rules(game_id);
CREATE INDEX IF NOT EXISTS ix_pricing_rules_product_id ON pricing_rules(product_id);

CREATE TABLE IF NOT EXISTS pricing_changes (
  id SERIAL PRIMARY KEY, batch_id VARCHAR(64) NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  old_price_tjs NUMERIC(12,2) NOT NULL, new_price_tjs NUMERIC(12,2) NOT NULL,
  purchase_tjs NUMERIC(12,2), exchange_rate NUMERIC(14,6), reason VARCHAR(24) NOT NULL DEFAULT 'manual',
  rolled_back BOOLEAN NOT NULL DEFAULT FALSE, admin_id INTEGER, created_at TIMESTAMP DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_pricing_changes_batch_id ON pricing_changes(batch_id);
CREATE INDEX IF NOT EXISTS ix_pricing_changes_product_id ON pricing_changes(product_id);

CREATE TABLE IF NOT EXISTS pricing_pending (
  id SERIAL PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  old_price_tjs NUMERIC(12,2) NOT NULL, proposed_price_tjs NUMERIC(12,2) NOT NULL,
  purchase_tjs NUMERIC(12,2), exchange_rate NUMERIC(14,6), reason VARCHAR(64) NOT NULL DEFAULT 'threshold',
  status VARCHAR(16) NOT NULL DEFAULT 'pending', created_at TIMESTAMP DEFAULT now(),
  resolved_at TIMESTAMP, resolved_by INTEGER
);
CREATE INDEX IF NOT EXISTS ix_pricing_pending_product_id ON pricing_pending(product_id);
CREATE INDEX IF NOT EXISTS ix_pricing_pending_status ON pricing_pending(status);

-- Down migration: 20261227_pricing_engine.down.sql
