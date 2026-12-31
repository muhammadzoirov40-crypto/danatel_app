-- Rollback-и migration-и provider_settings.
DROP INDEX IF EXISTS ix_provider_settings_provider_id;
DROP TABLE IF EXISTS provider_settings;
