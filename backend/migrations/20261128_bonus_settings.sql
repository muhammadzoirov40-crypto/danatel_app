-- 🎁 app_settings one-row bonus settings + audit
CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY,
  bonus_threshold_diram INTEGER NOT NULL DEFAULT 10000, -- 100 sm
  bonus_percent INTEGER NOT NULL DEFAULT 10,
  updated_at TIMESTAMP,
  updated_by INTEGER
);
INSERT INTO app_settings (id, bonus_threshold_diram, bonus_percent) VALUES (1, 10000, 10)
  ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS bonus_settings_audit (
  id SERIAL PRIMARY KEY,
  who_id INTEGER,
  "when" TIMESTAMP NOT NULL DEFAULT now(),
  old_threshold_diram INTEGER,
  old_percent INTEGER,
  new_threshold_diram INTEGER NOT NULL,
  new_percent INTEGER NOT NULL,
  ip VARCHAR(64)
);
