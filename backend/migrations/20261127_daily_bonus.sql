-- 🎁 Бонуси рӯзонаи харид (Daily Purchase Bonus) — 27.11.2026
--
-- Idempotent: CREATE TABLE IF NOT EXISTS + seed бо шарти "ҷадвал холӣ бошад".
-- Ҳеҷ маълумоти мавҷуда тағйир намеёбад ё ҳузф намешавад (backwards compatible).
-- Пул: NUMERIC(12,2) — ҲЕҘ ГОҲ float.
--
-- Иҷро:  python scripts/apply_migration.py
-- (ё иҷрои худкор ҳангоми оғози барнома: init_db/create_all ҳам ҷадвалро месозад)

CREATE TABLE IF NOT EXISTS bonus_tiers (
    id SERIAL PRIMARY KEY,
    threshold_amount NUMERIC(12,2) NOT NULL CHECK (threshold_amount > 0),
    bonus_amount NUMERIC(12,2) NOT NULL CHECK (bonus_amount > 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS daily_bonus_claims (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tier_id INTEGER NOT NULL REFERENCES bonus_tiers(id) ON DELETE CASCADE,
    bonus_date DATE NOT NULL,
    amount_given NUMERIC(12,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_daily_bonus_claim UNIQUE (user_id, tier_id, bonus_date)
);
CREATE INDEX IF NOT EXISTS ix_daily_bonus_claims_user_date
    ON daily_bonus_claims(user_id, bonus_date);

-- 3 сатҳи ибтидоӣ: 100→10, 300→30, 500→50
-- Ҳар як танҳо дар ҳолати номаҷудбудани ҳамон сатҳ → бозингарии дубра бехатар
INSERT INTO bonus_tiers (threshold_amount, bonus_amount, is_active, sort_order)
SELECT 100.00, 10.00, TRUE, 1
WHERE NOT EXISTS (SELECT 1 FROM bonus_tiers WHERE threshold_amount = 100.00);

INSERT INTO bonus_tiers (threshold_amount, bonus_amount, is_active, sort_order)
SELECT 300.00, 30.00, TRUE, 2
WHERE NOT EXISTS (SELECT 1 FROM bonus_tiers WHERE threshold_amount = 300.00);

INSERT INTO bonus_tiers (threshold_amount, bonus_amount, is_active, sort_order)
SELECT 500.00, 50.00, TRUE, 3
WHERE NOT EXISTS (SELECT 1 FROM bonus_tiers WHERE threshold_amount = 500.00);
