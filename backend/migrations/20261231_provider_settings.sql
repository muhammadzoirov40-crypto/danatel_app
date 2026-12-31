-- Up: ҳолати доимии фаъол/хомӯш будани чор API-и бозӣ.
-- Ин migration танҳо ҷадвали нав месозад ва ба products/games/orders даст намерасонад.
CREATE TABLE IF NOT EXISTS provider_settings (
    id SERIAL PRIMARY KEY,
    provider_id VARCHAR(32) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_provider_settings_provider_id UNIQUE (provider_id)
);

CREATE INDEX IF NOT EXISTS ix_provider_settings_provider_id
    ON provider_settings(provider_id);

-- Down (танҳо ҳангоми rollback-и тасдиқшуда):
-- DROP INDEX IF EXISTS ix_provider_settings_provider_id;
-- DROP TABLE IF EXISTS provider_settings;
