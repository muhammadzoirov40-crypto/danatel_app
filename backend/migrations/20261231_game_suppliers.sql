-- Up: интихоби манбаи асосӣ/захиравӣ барои экрани админ.
-- Ин migration additive аст ва ба products, нархҳо ва фармоишҳо даст намерасонад.
CREATE TABLE IF NOT EXISTS game_suppliers (
    id INTEGER PRIMARY KEY,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    supplier_id VARCHAR(32) NOT NULL,
    priority INTEGER NOT NULL DEFAULT 1,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_game_suppliers_game_supplier UNIQUE (game_id, supplier_id)
);

CREATE INDEX IF NOT EXISTS ix_game_suppliers_game_id ON game_suppliers(game_id);
CREATE INDEX IF NOT EXISTS ix_game_suppliers_supplier_id ON game_suppliers(supplier_id);

-- Down (алоҳида иҷро кунед, танҳо агар rollback лозим шавад):
-- DROP INDEX IF EXISTS ix_game_suppliers_supplier_id;
-- DROP INDEX IF EXISTS ix_game_suppliers_game_id;
-- DROP TABLE IF EXISTS game_suppliers;
