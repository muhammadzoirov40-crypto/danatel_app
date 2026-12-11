-- 📊 Панели идора → Омор (талаби соҳиб, 05.12.2026)
-- Индексҳо барои ҳисоби давра (Имрӯз | Ҳафта | Моҳ | Ҳама) ва чарти рӯзона.
-- Иҷро: python scripts/apply_migration.py (idempotent)

-- 1) Талаби техникӣ: orders(game_id, created_at, status)
CREATE INDEX IF NOT EXISTS idx_orders_game_created_status
    ON orders (game_id, created_at, status);

-- 2) Филтри давра БЕ бозӣ — картҳои Омор + чарт
CREATE INDEX IF NOT EXISTS idx_orders_created_at
    ON orders (created_at);

-- 3) Корбарони нав дар давраи Омор
CREATE INDEX IF NOT EXISTS idx_users_created_at
    ON users (created_at);
