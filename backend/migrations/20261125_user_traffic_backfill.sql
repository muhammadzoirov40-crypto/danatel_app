-- ⚽ Манбаи корбар + логҳои қулфи вуруд
-- ⚠️ Пеш аз иҷро: pg_dump > backup.sql (бо скрипти scripts/backup_db.sh)
-- Idempotent: якчанд маротиба иҷро кардан мумкин аст.

CREATE TABLE IF NOT EXISTS user_traffic (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    referral_code VARCHAR(16),
    channel VARCHAR(16) NOT NULL DEFAULT 'other',
    country VARCHAR(64),
    city VARCHAR(64),
    device VARCHAR(48),
    browser VARCHAR(48),
    ip_masked VARCHAR(64),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_traffic_user UNIQUE (user_id)
);
CREATE INDEX IF NOT EXISTS ix_user_traffic_user_id ON user_traffic(user_id);

CREATE TABLE IF NOT EXISTS login_block_logs (
    id SERIAL PRIMARY KEY,
    phone_masked VARCHAR(32) NOT NULL,
    ip_masked VARCHAR(64) NOT NULL,
    endpoint VARCHAR(24) NOT NULL DEFAULT 'login',
    retry_after INTEGER NOT NULL DEFAULT 300,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_login_block_logs_created_at ON login_block_logs(created_at);

-- Backfill: корбарони кӯҳна «мустақим» ҳисоб мешаванд; маълумоти номаълум → NULL
-- (интерфейс онро ҳамчун «—» нишон медиҳад).
INSERT INTO user_traffic (user_id, channel, created_at, updated_at)
SELECT u.id, 'direct', u.created_at, CURRENT_TIMESTAMP
FROM users u
WHERE NOT EXISTS (SELECT 1 FROM user_traffic t WHERE t.user_id = u.id);
