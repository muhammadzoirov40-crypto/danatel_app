-- Read-only schema dump generated from backend/danatel.db before implementation.
-- Data rows intentionally omitted.

CREATE TABLE alu_settings (
	id INTEGER NOT NULL, 
	cost_rate NUMERIC(12, 4) DEFAULT 11 NOT NULL, 
	retail_rate NUMERIC(12, 4) DEFAULT 42 NOT NULL, 
	markup_percent NUMERIC(8, 2) DEFAULT 0 NOT NULL, 
	markup_fixed NUMERIC(12, 2) DEFAULT 0 NOT NULL, 
	pricing_mode VARCHAR(16) DEFAULT 'preserve' NOT NULL, 
	auto_sync_hours INTEGER DEFAULT 6 NOT NULL, 
	add_new_packs BOOLEAN DEFAULT 1 NOT NULL, 
	updated_at DATETIME, 
	PRIMARY KEY (id)
);
CREATE TABLE app_settings (
	id INTEGER NOT NULL, 
	bonus_threshold_diram INTEGER DEFAULT 10000 NOT NULL, 
	bonus_percent INTEGER DEFAULT 10 NOT NULL, 
	updated_at DATETIME, 
	updated_by INTEGER, 
	PRIMARY KEY (id)
);
CREATE TABLE audit_logs (
	id INTEGER NOT NULL, 
	admin_id INTEGER, 
	action VARCHAR(64) NOT NULL, 
	entity VARCHAR(64) NOT NULL, 
	entity_id VARCHAR(64), 
	details TEXT, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE auth_identities (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	provider VARCHAR(16) NOT NULL, 
	provider_user_id VARCHAR(255) NOT NULL, 
	email VARCHAR(255), 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_auth_identity_provider_user UNIQUE (provider, provider_user_id)
);
CREATE TABLE balance_requests (
	id INTEGER NOT NULL, 
	user_id INTEGER, 
	amount_tjs NUMERIC(12, 2) NOT NULL, 
	receipt_file VARCHAR(512), 
	dc_ref VARCHAR(64), 
	dc_payment_url VARCHAR(512), 
	receipt_deadline DATETIME, 
	status VARCHAR(16) NOT NULL, 
	decided_by_id INTEGER, 
	decided_at DATETIME, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);
CREATE TABLE balance_transactions (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	admin_id INTEGER, 
	kind VARCHAR(16) NOT NULL, 
	amount NUMERIC(14, 2) NOT NULL, 
	balance_after NUMERIC(14, 2) NOT NULL, 
	reason TEXT, 
	order_id INTEGER, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(admin_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(order_id) REFERENCES orders (id) ON DELETE SET NULL
);
CREATE TABLE bonus_settings_audit (
	id INTEGER NOT NULL, 
	who_id INTEGER, 
	"when" DATETIME NOT NULL, 
	old_threshold_diram INTEGER, 
	old_percent INTEGER, 
	new_threshold_diram INTEGER NOT NULL, 
	new_percent INTEGER NOT NULL, 
	ip VARCHAR(64), 
	PRIMARY KEY (id)
);
CREATE TABLE bonus_tiers (
	id INTEGER NOT NULL, 
	threshold_amount NUMERIC(12, 2) NOT NULL, 
	bonus_amount NUMERIC(12, 2) NOT NULL, 
	is_active BOOLEAN DEFAULT 1 NOT NULL, 
	sort_order INTEGER, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE coin_transactions (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	kind VARCHAR(24) NOT NULL, 
	amount INTEGER NOT NULL, 
	coins_after INTEGER NOT NULL, 
	reason TEXT, 
	order_id INTEGER, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(order_id) REFERENCES orders (id) ON DELETE SET NULL
);
CREATE TABLE daily_bonus_claims (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	tier_id INTEGER NOT NULL, 
	bonus_date DATE NOT NULL, 
	amount_given NUMERIC(12, 2) NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_daily_bonus_claim UNIQUE (user_id, tier_id, bonus_date), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(tier_id) REFERENCES bonus_tiers (id) ON DELETE CASCADE
);
CREATE TABLE duel_kicks (
	id INTEGER NOT NULL, 
	duel_id INTEGER NOT NULL, 
	round_num INTEGER NOT NULL, 
	shooter_id INTEGER NOT NULL, 
	defender_id INTEGER NOT NULL, 
	aim_x FLOAT NOT NULL, 
	aim_y FLOAT NOT NULL, 
	power INTEGER NOT NULL, 
	defender_dive_x FLOAT NOT NULL, 
	defender_dive_y FLOAT NOT NULL, 
	result VARCHAR(8) NOT NULL, 
	decided_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_duel_kick_round UNIQUE (duel_id, round_num), 
	FOREIGN KEY(duel_id) REFERENCES duels (id) ON DELETE CASCADE, 
	FOREIGN KEY(shooter_id) REFERENCES users (id), 
	FOREIGN KEY(defender_id) REFERENCES users (id)
);
CREATE TABLE duel_state_snapshots (
	id INTEGER NOT NULL, 
	duel_id INTEGER NOT NULL, 
	round_num INTEGER NOT NULL, 
	shooter_id INTEGER NOT NULL, 
	defender_id INTEGER NOT NULL, 
	shooter_aim_x FLOAT, 
	shooter_aim_y FLOAT, 
	shooter_power INTEGER, 
	shooter_submitted_at DATETIME, 
	shooter_idem VARCHAR(64), 
	defender_dive_x FLOAT, 
	defender_dive_y FLOAT, 
	defender_submitted_at DATETIME, 
	defender_idem VARCHAR(64), 
	status VARCHAR(16) NOT NULL, 
	sudden_death BOOLEAN NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	resolved_at DATETIME, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_duel_state_round UNIQUE (duel_id, round_num), 
	FOREIGN KEY(duel_id) REFERENCES duels (id) ON DELETE CASCADE, 
	FOREIGN KEY(shooter_id) REFERENCES users (id), 
	FOREIGN KEY(defender_id) REFERENCES users (id)
);
CREATE TABLE duels (
	id INTEGER NOT NULL, 
	player_a_id INTEGER NOT NULL, 
	player_b_id INTEGER, 
	stake_tjs NUMERIC(12, 2) NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	invite_code VARCHAR(16) NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	expires_at DATETIME NOT NULL, 
	winner_id INTEGER, 
	payout_paid BOOLEAN NOT NULL, 
	commission_tjs NUMERIC(12, 2), 
	finished_at DATETIME, 
	player_a_seen_at DATETIME, 
	player_b_seen_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(player_a_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(player_b_id) REFERENCES users (id) ON DELETE CASCADE, 
	UNIQUE (invite_code), 
	FOREIGN KEY(winner_id) REFERENCES users (id) ON DELETE SET NULL
);
CREATE TABLE email_login_challenges (
	id INTEGER NOT NULL, 
	email_hash VARCHAR(64) NOT NULL, 
	code_hash VARCHAR(64) NOT NULL, 
	ip_hash VARCHAR(64) NOT NULL, 
	attempts INTEGER NOT NULL, 
	used BOOLEAN NOT NULL, 
	locked_until DATETIME, 
	expires_at DATETIME NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE face_challenges (
	id VARCHAR(40) NOT NULL, 
	action VARCHAR(16) NOT NULL, 
	ip VARCHAR(45), 
	used BOOLEAN NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	expires_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE face_credentials (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	descriptor_enc BLOB NOT NULL, 
	model_version VARCHAR(32) NOT NULL, 
	consent_at DATETIME NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE TABLE game_ids (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id VARCHAR(64) NOT NULL,
    nickname VARCHAR(64),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_game_ids_user_game_player UNIQUE (user_id, game_id, player_id)
);
CREATE TABLE games (
	id INTEGER NOT NULL, 
	slug VARCHAR(64) NOT NULL, 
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
	image_pad INTEGER NOT NULL, markup_percent NUMERIC(8, 2), 
	PRIMARY KEY (id)
);
CREATE TABLE login_block_logs (
    id SERIAL PRIMARY KEY,
    phone_masked VARCHAR(32) NOT NULL,
    ip_masked VARCHAR(64) NOT NULL,
    endpoint VARCHAR(24) NOT NULL DEFAULT 'login',
    retry_after INTEGER NOT NULL DEFAULT 300,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE markup_history (
	id INTEGER NOT NULL, 
	scope VARCHAR(16) NOT NULL, 
	scope_id INTEGER, 
	old_percent NUMERIC(8, 2), 
	new_percent NUMERIC(8, 2), 
	admin_id INTEGER, 
	note VARCHAR(255), 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE orders (
	id INTEGER NOT NULL, 
	user_id INTEGER, 
	game_id INTEGER NOT NULL, 
	product_id INTEGER NOT NULL, 
	player_id VARCHAR(64) NOT NULL, 
	player_nickname VARCHAR(128), 
	quantity INTEGER NOT NULL, 
	amount_tjs NUMERIC(12, 2) NOT NULL, 
	payment_method VARCHAR(32) NOT NULL, 
	status VARCHAR(24) NOT NULL, 
	dc_invoice_id VARCHAR(128), 
	dc_payment_url VARCHAR(512), 
	transaction_id VARCHAR(128), 
	language VARCHAR(5) NOT NULL, 
	telegram_chat_id VARCHAR(32), 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, client_token VARCHAR(64), receipt_file VARCHAR(512), receipt_text VARCHAR(512), receipt_at TIMESTAMP, access_token VARCHAR(64), region VARCHAR(64) DEFAULT '', fl_ref VARCHAR(64) DEFAULT '' NOT NULL, parts_done INTEGER NOT NULL DEFAULT 0, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(game_id) REFERENCES games (id) ON DELETE RESTRICT, 
	FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE RESTRICT
);
CREATE TABLE penalty_rounds (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	mode VARCHAR(8) NOT NULL, 
	bet NUMERIC(14, 2) NOT NULL, 
	zone INTEGER NOT NULL, 
	bot_zone INTEGER NOT NULL, 
	result VARCHAR(8) NOT NULL, 
	coefficient NUMERIC(10, 2) NOT NULL, 
	payout NUMERIC(14, 2) NOT NULL, 
	balance_after NUMERIC(14, 2) NOT NULL, 
	outcome VARCHAR(8), 
	miss_reason VARCHAR(8), 
	aim_x FLOAT, 
	aim_y FLOAT, 
	ball_x FLOAT, 
	ball_y FLOAT, 
	keeper_x FLOAT, 
	keeper_y FLOAT, 
	save_prob FLOAT, 
	speed_level VARCHAR(8), 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, idempotency_key VARCHAR(64), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE TABLE products (
	id INTEGER NOT NULL, 
	game_id INTEGER NOT NULL, 
	name_tj VARCHAR(128) NOT NULL, 
	name_ru VARCHAR(128) NOT NULL, 
	name_en VARCHAR(128) NOT NULL, 
	name_uz VARCHAR(128) NOT NULL, 
	price_tjs NUMERIC(12, 2) NOT NULL, 
	amount INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	is_popular BOOLEAN NOT NULL, 
	sort_order INTEGER NOT NULL, region VARCHAR(32) DEFAULT '' NOT NULL, sku VARCHAR(64) DEFAULT '' NOT NULL, cost_tjs NUMERIC(12, 2) DEFAULT 0 NOT NULL, provider VARCHAR(24) DEFAULT '' NOT NULL, ls_kind VARCHAR(16) DEFAULT '' NOT NULL, alu_usd NUMERIC(12, 4), markup_percent NUMERIC(8, 2), 
	PRIMARY KEY (id), 
	FOREIGN KEY(game_id) REFERENCES games (id) ON DELETE CASCADE
);
CREATE TABLE reviews (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	order_id INTEGER, 
	rating INTEGER NOT NULL, 
	text TEXT NOT NULL, 
	author_name VARCHAR(64), 
	is_approved BOOLEAN NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(order_id) REFERENCES orders (id) ON DELETE SET NULL
);
CREATE TABLE revoked_tokens (
	id INTEGER NOT NULL, 
	jti VARCHAR(80) NOT NULL, 
	user_id INTEGER, 
	reason VARCHAR(32) NOT NULL, 
	expires_at DATETIME NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE telegram_auth_replays (
	id INTEGER NOT NULL, 
	payload_hash VARCHAR(64) NOT NULL, 
	expires_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE topup_bonus_freezes (
	user_id INTEGER NOT NULL, 
	frozen BOOLEAN DEFAULT true NOT NULL, 
	reason VARCHAR(255), 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE TABLE topup_bonus_grants (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	balance_request_id INTEGER NOT NULL, 
	tier_id INTEGER, 
	topup_amount NUMERIC(12, 2) NOT NULL, 
	bonus_amount NUMERIC(12, 2) NOT NULL, 
	balance_after NUMERIC(14, 2) NOT NULL, 
	status VARCHAR(16) DEFAULT 'credited' NOT NULL, 
	wager_required NUMERIC(12, 2), 
	wagered NUMERIC(14, 2) DEFAULT '0' NOT NULL, 
	admin_id INTEGER, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	reversed_at DATETIME, 
	reversed_by_id INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_topup_bonus_grant_request UNIQUE (balance_request_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(balance_request_id) REFERENCES balance_requests (id) ON DELETE CASCADE, 
	FOREIGN KEY(tier_id) REFERENCES topup_bonus_tiers (id) ON DELETE SET NULL
);
CREATE TABLE topup_bonus_settings (
	id INTEGER NOT NULL, 
	enabled BOOLEAN DEFAULT false NOT NULL, 
	calc_mode VARCHAR(16) DEFAULT 'highest' NOT NULL, 
	first_topup_only BOOLEAN DEFAULT false NOT NULL, 
	daily_limit NUMERIC(12, 2), 
	monthly_limit NUMERIC(12, 2), 
	min_wager NUMERIC(12, 2), 
	promo_start DATETIME, 
	promo_end DATETIME, 
	reverse_on_refund BOOLEAN DEFAULT true NOT NULL, 
	summary_days INTEGER DEFAULT 3 NOT NULL, 
	quick_amounts TEXT, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE topup_bonus_tiers (
	id INTEGER NOT NULL, 
	min_amount NUMERIC(12, 2) NOT NULL, 
	bonus_amount NUMERIC(12, 2) NOT NULL, 
	is_active BOOLEAN DEFAULT true NOT NULL, 
	sort_order INTEGER DEFAULT '0' NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE user_product_prices (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	product_id INTEGER NOT NULL, 
	price_tjs NUMERIC(12, 2) NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_user_product_price UNIQUE (user_id, product_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE CASCADE
);
CREATE TABLE user_traffic (
	id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	referral_code VARCHAR(16), 
	channel VARCHAR(16) DEFAULT 'other' NOT NULL, 
	country VARCHAR(64), 
	city VARCHAR(64), 
	device VARCHAR(48), 
	browser VARCHAR(48), 
	ip_masked VARCHAR(64), 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE TABLE "user_traffic__serial_fix_old" (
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
CREATE TABLE users (
	id INTEGER NOT NULL, 
	telegram_id VARCHAR(32), 
	username VARCHAR(64), 
	full_name VARCHAR(128), 
	language VARCHAR(5) NOT NULL, 
	is_admin BOOLEAN NOT NULL, 
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, phone VARCHAR(32), password_hash VARCHAR(255), balance NUMERIC(14,2) NOT NULL DEFAULT 0, token_version INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0, referral_code VARCHAR(12), referred_by_id INTEGER, favorite_game VARCHAR(64), email VARCHAR(255), email_verified BOOLEAN NOT NULL DEFAULT 0, 
	PRIMARY KEY (id)
);
CREATE TABLE winter_settings (
	id INTEGER NOT NULL, 
	enabled BOOLEAN DEFAULT 0 NOT NULL, 
	snow_intensity VARCHAR(8) NOT NULL, 
	snow_size VARCHAR(8) DEFAULT 'medium' NOT NULL, 
	snow_speed VARCHAR(8) DEFAULT 'medium' NOT NULL, 
	snow_caps BOOLEAN DEFAULT 1 NOT NULL, 
	tile_caps BOOLEAN DEFAULT 1 NOT NULL, 
	icy_style BOOLEAN DEFAULT 1 NOT NULL, 
	icicles BOOLEAN DEFAULT 1 NOT NULL, 
	drifts BOOLEAN DEFAULT 1 NOT NULL, 
	mobile_snow BOOLEAN DEFAULT 1 NOT NULL, 
	schedule_enabled BOOLEAN DEFAULT 0 NOT NULL, 
	auto_start DATE, 
	auto_end DATE, 
	updated_at DATETIME, 
	updated_by INTEGER, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX ix_users_telegram_id ON users (telegram_id);
CREATE UNIQUE INDEX ix_games_slug ON games (slug);
CREATE INDEX ix_products_game_id ON products (game_id);
CREATE INDEX ix_orders_user_id ON orders (user_id);
CREATE INDEX ix_orders_game_id ON orders (game_id);
CREATE INDEX ix_orders_dc_invoice_id ON orders (dc_invoice_id);
CREATE INDEX ix_orders_status ON orders (status);
CREATE INDEX ix_balance_transactions_admin_id ON balance_transactions (admin_id);
CREATE INDEX ix_balance_transactions_created_at ON balance_transactions (created_at);
CREATE INDEX ix_balance_transactions_user_id ON balance_transactions (user_id);
CREATE INDEX ix_balance_transactions_kind ON balance_transactions (kind);
CREATE INDEX ix_balance_transactions_order_id ON balance_transactions (order_id);
CREATE INDEX ix_reviews_is_approved ON reviews (is_approved);
CREATE INDEX ix_reviews_user_id ON reviews (user_id);
CREATE INDEX ix_reviews_order_id ON reviews (order_id);
CREATE UNIQUE INDEX ix_revoked_tokens_jti ON revoked_tokens (jti);
CREATE INDEX ix_revoked_tokens_expires_at ON revoked_tokens (expires_at);
CREATE INDEX ix_revoked_tokens_user_id ON revoked_tokens (user_id);
CREATE INDEX ix_coin_transactions_kind ON coin_transactions (kind);
CREATE INDEX ix_coin_transactions_user_id ON coin_transactions (user_id);
CREATE INDEX ix_coin_transactions_created_at ON coin_transactions (created_at);
CREATE INDEX ix_coin_transactions_order_id ON coin_transactions (order_id);
CREATE INDEX ix_balance_requests_user_id ON balance_requests (user_id);
CREATE UNIQUE INDEX ix_balance_requests_dc_ref ON balance_requests (dc_ref);
CREATE INDEX ix_balance_requests_status ON balance_requests (status);
CREATE INDEX ix_user_traffic_user_id ON "user_traffic__serial_fix_old"(user_id);
CREATE INDEX ix_login_block_logs_created_at ON login_block_logs(created_at);
CREATE INDEX ix_game_ids_user_id ON game_ids(user_id);
CREATE INDEX ix_game_ids_game_id ON game_ids(game_id);
CREATE INDEX ix_user_product_prices_user_id ON user_product_prices (user_id);
CREATE INDEX ix_user_product_prices_product_id ON user_product_prices (product_id);
CREATE UNIQUE INDEX ix_face_credentials_user_id ON face_credentials (user_id);
CREATE INDEX ix_penalty_rounds_result ON penalty_rounds (result);
CREATE INDEX ix_penalty_rounds_user_id ON penalty_rounds (user_id);
CREATE INDEX ix_penalty_rounds_created_at ON penalty_rounds (created_at);
CREATE INDEX ix_penalty_rounds_mode ON penalty_rounds (mode);
CREATE INDEX ix_face_challenges_expires_at ON face_challenges (expires_at);
CREATE INDEX ix_daily_bonus_claims_tier_id ON daily_bonus_claims (tier_id);
CREATE INDEX ix_daily_bonus_claims_user_id ON daily_bonus_claims (user_id);
CREATE INDEX ix_daily_bonus_claims_bonus_date ON daily_bonus_claims (bonus_date);
CREATE INDEX ix_topup_bonus_grants_user_id ON topup_bonus_grants (user_id);
CREATE INDEX ix_topup_bonus_grants_tier_id ON topup_bonus_grants (tier_id);
CREATE INDEX ix_topup_bonus_grants_balance_request_id ON topup_bonus_grants (balance_request_id);
CREATE INDEX ix_topup_bonus_grants_created_at ON topup_bonus_grants (created_at);
CREATE INDEX ix_duels_winner_id ON duels (winner_id);
CREATE INDEX ix_duels_player_b_id ON duels (player_b_id);
CREATE INDEX ix_duels_player_a_id ON duels (player_a_id);
CREATE INDEX ix_duel_kicks_duel_id ON duel_kicks (duel_id);
CREATE INDEX ix_duel_kicks_defender_id ON duel_kicks (defender_id);
CREATE INDEX ix_duel_kicks_shooter_id ON duel_kicks (shooter_id);
CREATE INDEX ix_duel_state_snapshots_defender_id ON duel_state_snapshots (defender_id);
CREATE INDEX ix_duel_state_snapshots_shooter_id ON duel_state_snapshots (shooter_id);
CREATE INDEX ix_duel_state_snapshots_duel_id ON duel_state_snapshots (duel_id);
CREATE UNIQUE INDEX uq_products_game_sku ON products (game_id, sku) WHERE sku <> '';
CREATE INDEX ix_auth_identities_provider ON auth_identities (provider);
CREATE INDEX ix_auth_identities_email ON auth_identities (email);
CREATE INDEX ix_auth_identities_user_id ON auth_identities (user_id);
CREATE INDEX ix_email_login_challenges_ip_hash ON email_login_challenges (ip_hash);
CREATE INDEX ix_email_login_challenges_email_hash ON email_login_challenges (email_hash);
CREATE UNIQUE INDEX ix_telegram_auth_replays_payload_hash ON telegram_auth_replays (payload_hash);
CREATE INDEX ix_markup_history_admin_id ON markup_history (admin_id);
CREATE INDEX ix_markup_history_scope_id ON markup_history (scope_id);
CREATE INDEX ix_markup_history_scope ON markup_history (scope);
COMMIT;

