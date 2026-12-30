"""Танзимоти лоиҳа аз файлҳои .env."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ДАТАБЕС
    DATABASE_URL: str = "postgresql+psycopg2://danatel:danatel_secret@localhost:5432/danatel"

    # АМНИЯТ
    SECRET_KEY: str = "dev_secret_change_me"
    # ⚠️ Ин танҳо барои иттилоот аст: алгоритми воқеии имзо дар
    #    app/security.py ба `HS256` маҳкам шудааст ва аз .env ҚАБУЛ НАМЕШАВАД
    #    (то касе алгоритми `none` ё дигарро ҷорӣ карда натавонад).
    ALGORITHM: str = "HS256"
    # ⏳ Токени дастрасӣ: 15 рӯз (21600 дақиқа) → корбар дар 1 моҳ тақрибан
    #    2 бор ба вуруд меравад (талаби соҳиб, 31.10.2026).
    #    Токен дар localStorage нигоҳ дошта мешавад → баромад аз браузер
    #    ҳисобро хориҷ намекунад; танҳо баъди 15 рӯз вуруди нав лозим аст.
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 21600

    # 😶 FACE AUTHENTICATION — маълумоти биометрӣ
    #    Калиди рамзгузории AES-256-GCM (base64, 32 байт). Холӣ →
    #    аз SECRET_KEY худкор (SHA-256) — бе танзими иловагӣ устувор.
    FACE_ENCRYPTION_KEY: str = ""
    #    Ҳадди муқоисаи чеҳра: евклидӣ байни векторҳои L2-normalized.
    #    0.6 = ҳамон чӣ face-api.js дар намунаҳояш истифода мекунад.
    FACE_MATCH_THRESHOLD: float = 0.6

    # DC WALLET
    DC_MERCHANT_ID: str = ""
    DC_SECRET_KEY: str = ""
    DC_API_URL: str = "https://api.dcpay.tj"
    DC_WEBHOOK_URL: str = ""
    # 🔔 Пуш-огоҳиномаҳои DC аз телефони соҳиб → POST /api/webhook/dc-push
    #    (X-Secret-Token). Холӣ → ҳамаи пушҳо РАД мешаванд (403).
    DC_PUSH_TOKEN: str = ""

    # 💳 ПАРДОХТИ БЕРУНӢ (линк + чек) — ҳамон усули боти Telegram
    # Линки пардохт; {amount} бо маблағи фармоиш иваз мешавад
    PAYMENT_LINK_URL: str = ""
    PAYMENT_CARD_NUMBER: str = ""
    PAYMENT_CARD_HOLDER: str = ""
    PAYMENT_PHONE: str = ""

    # TELEGRAM
    TELEGRAM_BOT_TOKEN: str = ""
    # 🤖 БОТИ ДУЮМ (талаби соҳиб 12.12.2026): «ҳардуяш кор кунад».
    #    Холӣ → танҳо боти аввал. Ҳамон handler-ҳоро истифода мекунад,
    #    аммо ҷудо polling мекунад (Dispatcher-и алоҳида + router-и нусха).
    TELEGRAM_BOT_TOKEN_2: str = ""
    TELEGRAM_ADMIN_CHAT_ID: str = ""

    # ===== DC City (pay.dc.tj) — пардохти воқеӣ =====
    PAYDC_URL: str = "https://pay.dc.tj/"
    PAYDC_ENABLED: bool = True
    PAYDC_ACCOUNT: str = "9762000220865843"
    PAYDC_ARTICUL: str = "133"
    PAYDC_DESCRIPTION: str = "donatshop"

    # 🔄 ИМПОРТИ МАЪЛОМОТ аз боти Telegram (фақат DB, токен истифода намешавад)
    # Масалан: postgresql+psycopg://postgres:pass@127.0.0.1:5432/fastapi
    BOT_DATABASE_URL: str = ""

    # 🔍 ЛОГИНИ НИК (FireLoot partner API) — ҳамон калиди бот
    FIRELOOT_API_URL: str = "https://partner.firelootshop.com/api/v1"
    FIRELOOT_API_KEY: str = ""

    # 🎯 LEAK STUDIO BD (Public API) — лайкҳои FF + авто-лайк (талаби соҳиб 20.11.2026):
    #    «Free Fire аз API-и ман (FireLoot) мемонад, лайкҳо аз Studio API».
    #    Калид ТАНҲО дар .env-и сервер (ҳаргиз дар GitHub!).
    LEAKSTUDIO_API_URL: str = "https://leakstudiobd.com/api/public"
    LEAKSTUDIO_API_KEY: str = ""

    # 🎮 ALU (aluu.in) — бозиҳои топ-ап. Ду калид ТАНҲО дар .env-и сервер:
    #    ALU_API_KEY   = x-api-key барои ҳамаи дархостҳо
    #    ALU_SECRET_KEY = барои имзои webhook (HMAC_SHA256) — аз профил
    # ⚠️ IP-и сервер бояд дар профили aluu.in whitelist шавад, вагарна 403.
    ALU_API_URL: str = "https://aluu.in"
    ALU_API_KEY: str = ""
    ALU_SECRET_KEY: str = ""
    # 🪝 Вебхуки ниҳоии фармоиш (HTTPS + домени оммавӣ лозим аст).
    #    Бе ин ALU сифоро рад мекунад:
    #      alu_partner_webhook_url is required (or set a default webhook URL)
    #    Мисол: ALU_WEBHOOK_URL=https://donatshop.example/api/webhook/alu
    ALU_WEBHOOK_URL: str = ""
    # 🚫 Агар true (пешфарз) ҳангоми оғози сервер:
    #      • ALU_API_KEY ворид аст, вале ALU_WEBHOOK_URL холӣ →
    #        логи CRITICAL + хабар ба админ + Telegram-бот ОҒОЗ НАМЕШАВАД;
    #      • ҳар фармоиши ALU ҳам бе фиристодан НОКОМ + баргардони пул мешавад.
    #    Агар дар панели aluu.in «default webhook URL» гузошта бошед → false.
    ALU_WEBHOOK_REQUIRED: bool = True

    # Toplane B2B reseller API. Ключ танҳо дар backend/.env нигоҳ дошта мешавад.
    TOPLANE_API_URL: str = "https://toplaneb2b.com/api/v1"
    TOPLANE_API_KEY: str = ""
    TOPLANE_WEBHOOK_SECRET: str = ""

    # 🪙 PERS COINS (тангаҳои дохилӣ) — ҳамаи рақамҳо аз .env танзим мешаванд
    #    💱 НАРХИ ТАНИМОӢ (танзими соҳиб, 06.11.2026):
    #       10 сомонӣ = 1 танга (ислоҳи соҳиб: «аз 10 сомонӣ 1 коин диҳад»)
    #       5 танга = 1 сомонӣ  →  50 танга = 10 сомонӣ
    #    cashback: ҳар 1 сомонии фармоиши ИҶРОЧУДА = COINS_PER_TJS танга
    #       0.1 танга = 1 сомонӣ → cashback = 2 % аз фармоиши иҷрочуда
    COINS_PER_TJS: float = 0.1
    #    иваз ба баланс: COINS_TO_TJS танга = 1 сомонӣ (адади куллӣ)
    COINS_TO_TJS: int = 5
    #    даъват: ҳангоми қайди дӯст тавассути линки шахсӣ (як дафъа)
    #       даъваткунанда: ҳар 2 даъватшуда = REFERRAL_PAIR_COINS танга
    #       (10 дӯст → 5 танга = 1 сомонӣ) · дӯст 10 танга = 2 сомонӣ
    REFERRAL_PAIR_COINS: int = 1
    REFERRAL_FRIEND_COINS: int = 10
    #    хароҷоти як гардиши чарх (Фаза 2) → 50 танга = 10 сомонӣ
    SPIN_COST_COINS: int = 50
    #    ҳадди ақал барои иваз ба баланс = хароҷоти як гардиш
    #       50 танга = 10 сомонӣ
    COINS_MIN_EXCHANGE: int = 50
    #    ивази баланс → танга (самти нав, 27.10.2026): 1 сомонӣ = COINS_TO_TJS танга
    #       ҳадди ақал: TJS_TO_COINS_MIN сомонӣ (танҳо адади куллӣ)
    TJS_TO_COINS_MIN: int = 1

    # БАРНАМА
    FRONTEND_URL: str = "http://localhost:5173"
    ADMIN_PHONE: str = "992000000000"
    ADMIN_PASSWORD: str = "admin"

    # 📧 ИМОЛА / EMAIL (SMTP)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@danatel.tj"
    SMTP_FROM_NAME: str = "Danatel.tj"
    TEST_EMAIL: str = ""
    # 📩 Огоҳиномаи EMAIL барои админ ҳангоми пур кардани баланси корбар
    #    (холӣ → хомӯш; SMTP ҳам холӣ → email намеравад, баланс ҳамон тавр
    #    сабт мешавад — хатогии email ҷавобро бозмедорад)
    ADMIN_EMAIL: str = ""

    # Единый Login: OAuth providers фаъол мешаванд, агар ҳамаи env-ҳо пур бошанд.
    AUTH_EMAIL_CODE_SECRET: str = ""
    AUTH_PUBLIC_BASE_URL: str = ""
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = ""
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    GITHUB_REDIRECT_URI: str = ""
    APPLE_CLIENT_ID: str = ""
    APPLE_TEAM_ID: str = ""
    APPLE_KEY_ID: str = ""
    APPLE_PRIVATE_KEY: str = ""
    APPLE_CLIENT_SECRET: str = ""
    APPLE_REDIRECT_URI: str = ""
    TELEGRAM_LOGIN_BOT_ID: str = ""
    TELEGRAM_LOGIN_REDIRECT_URI: str = ""

    # ===== 🔐 МУҲОФИЗАТ АЗ BRUTE-FORCE (Redis + Lua, atomic) =====
    # Холӣ → ҳисобкунакҳо дар хотира (як process) кор мекунанд.
    REDIS_URL: str = ""
    LOGIN_MAX_ATTEMPTS: int = 3        # то 3 кӯшиши ноком
    LOGIN_LOCK_SECONDS: int = 300      # қулф 5 дақиқа
    # Номҳои кӯҳна барои мутобиқат (бартарӣ ба навиҳо дода мешавад)
    LOGIN_FAIL_LIMIT: int = 3
    LOGIN_BLOCK_SECONDS: int = 300

    # ===== 🧵 ВАЗИФАҲОИ ЗАМИНАВӢ (Celery) =====
    # Холӣ → вазифаҳо дар ҳамон process бо asyncio.create_task иҷро мешаванд.
    CELERY_BROKER_URL: str = ""
    CELERY_RESULT_BACKEND: str = ""
    # 📍 GeoIP (ихтиёрӣ): файли .mmdb (MaxMind GeoLite2). Набошад → танҳо
    #    кишвар аз сарлавҳаи `X-Country-Code` / `CF-IPCountry`.
    GEOIP_DB_PATH: str = ""
    # 📡 Проксиҳои боэътимод — танҳо аз инҳо X-Forwarded-For хонда мешавад
    # (кома-ҷудо: "127.0.0.1,10.0.0.0/8"). Холӣ → шабакаҳои дохилӣ.
    TRUSTED_PROXIES: str = ""

    # 🏭 МУҲИТ: production / development / test
    ENVIRONMENT: str = "production"
    # 📄 Swagger UI + OpenAPI. Дар production беҳтар хомӯш аст
    #    (ба ҷои он → хатогиҳои иттилоотӣ). Барои рушд: ENABLE_DOCS=true
    ENABLE_DOCS: bool = False

    # ===== ⚙️ ХОМУШКУНИҲО (аз .env) =====
    # ⚠️ БОЯД АЗ `settings` ХОНДА ШАВАД, на аз `os.getenv`:
    #    pydantic-и `env_file=".env"` ба `os.environ` НАМЕРАСАД →
    #    `os.getenv("DISABLE_REALTIME")` ҳамеша холӣ бармегардад ва
    #    танзими .env нодида гирифта мешавад (мас.: realtime ҳар 3s
    #    ба PostgreSQL-и нодуруст мезанад → Traceback дар лог).
    DISABLE_REALTIME: bool = False
    DISABLE_CATALOG_SYNC: bool = False
    # 💠 Ҷадвалбандии синхрони ALU (ҳар N соат аз alu_settings.auto_sync_hours)
    DISABLE_ALU_SYNC: bool = False
    # 💲 Pricing engine auto-run: пешфарз хомӯш, то бе тасдиқ нархи воқеӣ иваз нашавад.
    PRICING_AUTO_ENABLED: bool = False
    PRICING_AUTO_INTERVAL_MINUTES: int = 60
    DISABLE_DELIVERY: bool = False
    DISABLE_TELEGRAM: bool = False
    # 📦 Масири файли APK (холӣ → frontend/dist)
    APK_FILE: str = ""

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
