-- 🎁 Бонуси пур кардани баланс (Top-up Bonus) — 27.11.2026
--
-- Қоида: 100 sm → +10 sm · 300 sm → +30 sm · 500 sm → +50 sm (10%)
-- Idempotent: CREATE TABLE IF NOT EXISTS + INSERT ... WHERE NOT EXISTS.
-- Ҳеҷ маълумоти мавҷуда тағйир намеёбад ё ҳузф намешавад.
-- Пул: NUMERIC(12,2) / NUMERIC(14,2) — ҲЕҘ ГОҲ float.
--
-- Иҷро:  python scripts/apply_migration.py
-- (init_db/create_all ҳангоми оғоз ҳам ҷадвалҳоро месозад)

CREATE TABLE IF NOT EXISTS topup_bonus_tiers (
    id SERIAL PRIMARY KEY,
    min_amount NUMERIC(12,2) NOT NULL CHECK (min_amount > 0),
    bonus_amount NUMERIC(12,2) NOT NULL CHECK (bonus_amount > 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_topup_bonus_tiers_min
    ON topup_bonus_tiers (min_amount);

CREATE TABLE IF NOT EXISTS topup_bonus_grants (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    balance_request_id INTEGER NOT NULL
        REFERENCES balance_requests(id) ON DELETE CASCADE,
    tier_id INTEGER REFERENCES topup_bonus_tiers(id) ON DELETE SET NULL,
    topup_amount NUMERIC(12,2) NOT NULL,
    bonus_amount NUMERIC(12,2) NOT NULL,
    balance_after NUMERIC(14,2) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'credited',
    wager_required NUMERIC(12,2),
    wagered NUMERIC(14,2) NOT NULL DEFAULT 0,
    admin_id INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    reversed_at TIMESTAMP,
    reversed_by_id INTEGER,
    CONSTRAINT uq_topup_bonus_grant_request UNIQUE (balance_request_id)
);
CREATE INDEX IF NOT EXISTS ix_topup_bonus_grants_user
    ON topup_bonus_grants (user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_topup_bonus_grants_status
    ON topup_bonus_grants (status);

CREATE TABLE IF NOT EXISTS topup_bonus_settings (
    id INTEGER PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    calc_mode VARCHAR(16) NOT NULL DEFAULT 'highest',
    first_topup_only BOOLEAN NOT NULL DEFAULT FALSE,
    daily_limit NUMERIC(12,2),
    monthly_limit NUMERIC(12,2),
    min_wager NUMERIC(12,2),
    promo_start TIMESTAMP,
    promo_end TIMESTAMP,
    reverse_on_refund BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS topup_bonus_freezes (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    frozen BOOLEAN NOT NULL DEFAULT TRUE,
    reason VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Сатҳҳои ибтидоӣ (фаъол) — танҳо агар ҷадвал холӣ бошад
INSERT INTO topup_bonus_tiers (min_amount, bonus_amount, is_active, sort_order)
SELECT 100.00, 10.00, TRUE, 1
WHERE NOT EXISTS (SELECT 1 FROM topup_bonus_tiers WHERE min_amount = 100.00);

INSERT INTO topup_bonus_tiers (min_amount, bonus_amount, is_active, sort_order)
SELECT 300.00, 30.00, TRUE, 2
WHERE NOT EXISTS (SELECT 1 FROM topup_bonus_tiers WHERE min_amount = 300.00);

INSERT INTO topup_bonus_tiers (min_amount, bonus_amount, is_active, sort_order)
SELECT 500.00, 50.00, TRUE, 3
WHERE NOT EXISTS (SELECT 1 FROM topup_bonus_tiers WHERE min_amount = 500.00);

-- Сатри танзимот: бонус ХОМУШ то админ фаъол накунад
INSERT INTO topup_bonus_settings (id, enabled, calc_mode, reverse_on_refund)
SELECT 1, FALSE, 'highest', TRUE
WHERE NOT EXISTS (SELECT 1 FROM topup_bonus_settings WHERE id = 1);
