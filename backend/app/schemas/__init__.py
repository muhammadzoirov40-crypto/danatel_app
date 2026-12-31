"""Pydantic схемаҳо барои ворид ва баромади маълумот."""
from datetime import datetime
from decimal import Decimal

from pydantic import model_validator, BaseModel, ConfigDict, Field, field_validator

# =====================================================================
# 🛡️ Тартиби безопаснии текстҳои пурсишуда ба UI
# =====================================================================


def clean_nickname(value: str | None) -> str | None:
    """Ники пурсишударо санчат: трим, контрол-ҳоро полох кунед, дарозии >64 қат' кунед."""
    if value is None:
        return None
    cleaned = "".join(ch for ch in str(value).strip() if ch.isprintable())
    return cleaned[:64] or None


def clean_external_id(value: str) -> str:
    """IDи бозӣи пурсишударо санчат: трим, контрол-ҳоро полох кунед, дарозии >64 қат' кунед."""
    cleaned = "".join(ch for ch in str(value).strip() if ch.isprintable())
    return cleaned[:64]


# =====================================================================
# 🔐 АВТОРИЗАТСИЯ
# =====================================================================


class LoginRequest(BaseModel):
    phone: str
    password: str


class EmailLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    language: str | None = Field(default=None, max_length=5)


class EmailVerifyRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class RegisterRequest(BaseModel):
    """📱 Қайди корбари нав."""

    phone: str
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=128)
    language: str = Field(default="tj", max_length=5)
    # 🔗 Коди даъвати дӯст (аз линки шахсӣ) — агар нодуруст бошад, нодида гирифта мешавад
    referral_code: str | None = Field(default=None, max_length=16)


class ChangePasswordRequest(BaseModel):
    """🔐 Ивазкунии парол (танҳо барои корбари вурудкарда)."""

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    is_admin: bool = False
    # 🔗 Оё қайд бо линки даъвати дӯст буд? (тасдиқ барои интерфейс)
    referral_applied: bool = False


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    telegram_id: str | None = None
    phone: str | None = None
    email: str | None = None
    email_verified: bool = False
    username: str | None = None
    full_name: str | None = None
    avatar_url: str | None = None
    language: str = "tj"
    is_admin: bool = False
    # 💰 Баланси ҷорӣ бо сомонӣ
    balance: Decimal = Decimal("0.00")
    created_at: datetime


# =====================================================================
# 🎮 БОЗӢ
# =====================================================================


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    price_tjs: Decimal
    amount: int
    is_popular: bool = False
    is_active: bool = True
    # 🌍 Минтақа (FireLoot): "CIS", "BANGLADESH" …; "" = барои ҳама
    region: str = ""
    # 🔥 sku дар каталоги FireLoot (пайваст барои намоиши $) + 💲 нархи харид
    sku: str | None = None
    cost_tjs: Decimal = Decimal("0")
    # 🎯 Провайдери иҷро: "" = FireLoot (пешфарз), "leakstudio" = Leak Studio BD
    provider: str = ""
    # 🎯 Навъи маҳсулоти Leak Studio: likes | auto_likes | diamonds | levelup | indonesia
    ls_kind: str = ""


class PublicStats(BaseModel):
    """📊 Омори умумӣ барои саҳифаи асосӣ (рафтори воқеӣ, ҳассос нест)."""

    orders_delivered: int = 0
    users_total: int = 0


# =====================================================================
# ⭐ ОТЗЫВҲО / РЕЙТИНГИ ВОҚЕӢ
# =====================================================================


class ReviewCreate(BaseModel):
    """Навиштани отзыв — танҳо барои муштарии бо фармоиши иҷрочуда."""

    rating: int = Field(ge=1, le=5)
    text: str = Field(min_length=5, max_length=600)
    order_id: int | None = None
    author_name: str | None = Field(default=None, max_length=64)


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    author_name: str
    rating: int
    text: str
    created_at: datetime

    @field_validator("author_name", mode="before")
    @classmethod
    def _anon(cls, v):
        return v or "Муштарӣ"


class ReviewSummary(BaseModel):
    """Ҳисобот барои саҳифаи асосӣ."""

    rating_avg: float = 0.0
    reviews_total: int = 0
    # Оё корбари ҷорӣ ҳуқуқи навиштани отзыв дорад (фармоиши иҷрочуда)
    can_review: bool = False
    my_review_id: int | None = None


class GameOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    # Нишонаи манбаи каталоги оммавӣ (масалан FireLoot ё B2B).
    # Номи аслии бозӣ қасдан дар ``name`` бетағйир мемонад.
    catalog_label: str | None = None
    # Номҳои манбаъ танҳо барои панели админ пур карда мешаванд.
    catalog_sources: list[str] = Field(default_factory=list)
    emoji: str
    currency: str
    # NULL-ро ба пешфарз табдил медиҳад — барои ҷадвалҳои кӯҳна
    requires_player_id: bool = True
    player_id_label: str = "Player ID"
    image_url: str | None = None
    image_pad: int = 0
    # 📊 Барои саҳифаи асосӣ (промо-картоҳо)
    min_price_tjs: Decimal | None = None
    products_count: int = 0
    # Админка использует это поле для компактного списка игры; для публичных
    # ответов значение остаётся совместимым и по умолчанию равно нулю.
    regions_count: int = 0
    is_popular: bool = False
    delivered_count: int = 0
    # 🔴 Соҳиб 03.12.2026 — хомӯш/фаъолии бозӣ. Пеш НЕСТ БУД, пас
    #    панели admin ҳолатро намедид ва бозиро пинҳон карда намешуд.
    #    Пешфарз True — ҷадвалҳои кӯҳна ва ҷавобҳои кушодаву кушода шикастан.
    is_active: bool = True
    # 🖼️ Thumbnail-и ҳамон-маҳаллӣ (144/288 WebP). Пеш 159 расм аз
    #    `aluu.in` бо PNG-ҳои пурра меомаданд (то 530 KB барои айкони
    #    72px; 38.48 MB дар ҷамъ) → ҳоло 93% хурдтар ва ҳамон-маҳаллӣ.
    thumb: str | None = None
    thumb_srcset: str | None = None

    @model_validator(mode="after")
    def _thumbs(self) -> "GameOut":
        """Суратҳои thumbnail-ро аз `slug` месозад.

        Ҳамаи ҷойҳое, ки `GameOut` месозанд (рӯйхат, тафсилот, admin) →
        худкор URL мегиранд. Агар файл набошад (бозии нав / манбаи хато) →
        `GameLogo` аввал ба `image_url` бармегардад, баъд ба иконкаи фолбэк.
        """
        if not self.thumb and self.slug:
            base = f"/thumbs/{self.slug}"
            self.thumb = f"{base}-144.webp"
            self.thumb_srcset = f"{base}-144.webp 144w, {base}-288.webp 288w"
        return self

    @field_validator("requires_player_id", mode="before")
    @classmethod
    def _req_pid(cls, v):
        return True if v is None else v

    @field_validator("player_id_label", mode="before")
    @classmethod
    def _pid_label(cls, v):
        return "Player ID" if v in (None, "") else v

    @field_validator("image_pad", mode="before")
    @classmethod
    def _img_pad(cls, v):
        return 0 if v is None else v


class GameDetailOut(GameOut):
    products: list[ProductOut] = []
    # 🌍 Минтақаҳои каталоги FireLoot (танаҳо зиёда аз 1 → интихоб дар UI)
    regions: list[str] = []
    # 🎮 Бозӣ Zone/Server ID талаб мекунад (MLBB)
    needs_zone: bool = False
    # ✅ Бозии бо МАТНӢ (GrowID / Username / @username) — на рақам
    needs_text_id: bool = False


# =====================================================================
# 📦 ФАРМОИШ
# =====================================================================


class OrderCreate(BaseModel):
    game_slug: str
    product_id: int
    # 🔢 Миқдор (20.12.2026): шумораи якхелаҳои маҳсулот.
    #    Ҳамагӣ = НАРХИ ЯК ЭЛЕМЕНТ × Миқдор. Пешфарз 1, маҳдуд 1..100
    #    (ҳамон маҳдудоти leakstudio / фронт).
    quantity: int = Field(default=1, ge=1, le=100)
    player_id: str = Field(min_length=2, max_length=64)
    # 🏷️ Ник-и снепшот: дар фармоиш ҳамчун ники ID-и интихобшуда гузошта мешавад.
    player_nickname: str | None = Field(default=None, max_length=64)
    language: str = Field(default="tj", max_length=5)

    @field_validator("player_nickname", mode="before")
    @classmethod
    def _trim_player_nickname(cls, v):
        return clean_nickname(v)

    # 🌍 Минтақаи интихобшуда (CIS / BRAZIL / MLBB RUSSIA …) — барои иҷро
    region: str = Field(default="", max_length=64)

    # 💳 Усули пардохт: "dc_wallet" | "balance" (аз ҳамён)
    payment_method: str = Field(default="dc_wallet", max_length=32)
    # 🛡️ Идемпотентность — аз донати такрорӣ (дублировка) манъ мекунад
    client_token: str | None = Field(default=None, max_length=64)


# =====================================================================
# 💰 БАЛАНС / ҲАМЁН
# =====================================================================


class BalanceOut(BaseModel):
    """Баланси ҷории корбар."""

    user_id: int
    balance: Decimal


class BalanceAdjustRequest(BaseModel):
    """Admin ба баланси корбар маблағ илова мекунад."""

    user_id: int
    amount: Decimal = Field(gt=0, description="Маблағ бояд аз сифат зиёд бошад")
    reason: str | None = Field(default=None, max_length=255)


class BalanceTransactionOut(BaseModel):
    """Як сатри таърихи баланс."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    admin_id: int | None = None
    kind: str
    amount: Decimal
    balance_after: Decimal
    reason: str | None = None
    order_id: int | None = None
    created_at: datetime
    # Барои нишон дар ҷадвал
    admin_name: str | None = None


# =====================================================================
# 🪙 PERS COINS
# =====================================================================


class CoinTxOut(BaseModel):
    """Як сатри таърихи тангаҳо."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    amount: int
    coins_after: int
    reason: str | None = None
    created_at: datetime


class CoinsMeOut(BaseModel):
    """Тангаҳои корбар + қоидаҳои ҳисоб (аз .env, на аз фронт)."""

    coins: int = 0
    coins_per_tjs: float = 0.1   # ҳар 1 сомонӣ = N танга (cashback) — 0.1 = 10 сомонӣ → 1 танга
    exchange_rate: int = 100     # N танга = 1 сомонӣ
    min_exchange: int = 100      # ҳадди ақал барои ивази танга ба баланс
    referral_code: str = ""
    referred_count: int = 0
    # 🔗 Қоидаи даъват: ҳар 2 даъватшуда = N танга (аз .env)
    referral_pair_coins: int = 0
    history: list[CoinTxOut] = []


class CoinsExchangeOut(BaseModel):
    """Натиҷаи ивази танга ба баланс."""

    coins: int
    balance: Decimal
    credited_tjs: Decimal
    spent_coins: int


# =====================================================================
# ⚽ ПЕНАЛТИ (Фаза 3)
# =====================================================================


class PenaltyTierOut(BaseModel):
    """Як қатори «шарт → эҳтимолиёт + кэффициент» (азҷадвали админ)."""

    min_bet: Decimal
    max_bet: Decimal
    win_prob: float
    # Холӣ = кэффициенти худи режим (modes) истифода мешавад
    coefficient: Decimal | None = None


class PenaltyConfigOut(BaseModel):
    """Маълумоти оммавии бозӣ барои саҳифа (бе маълумоти шахсӣ)."""

    enabled: bool = True
    min_bet: Decimal = Decimal("1.00")
    max_bet: Decimal = Decimal("500.00")
    # Шумораи зонаҳои дарвоза (0..zones-1)
    zones: int = 6
    modes: list[str] = ["shoot", "defend"]
    # Кэффициенти пешфарзи режим (агар дар сатр набошад)
    mode_coefficients: dict[str, Decimal] = {}
    # Ҷадвали душворӣ: баланс → эҳтимолиёр бурд + кэффициент
    tiers: list[PenaltyTierOut] = []


class PenaltyPlayIn(BaseModel):
    """Дархости як давр — фронт ТАНҲО режим, шарт ва зона мефиристад."""

    mode: str = Field(pattern="^(shoot|defend)$")
    bet: Decimal = Field(gt=0)
    zone: int = Field(ge=0, le=5)
    # optional precise shot (0..1); `zone` still works backwards-compat
    x: float | None = Field(default=None, ge=0.0, le=1.0, allow_inf_nan=False)
    y: float | None = Field(default=None, ge=0.0, le=1.0, allow_inf_nan=False)
    speed: float | None = Field(default=None, ge=0.0, le=1.0, allow_inf_nan=False)
    speed_level: str | None = None  # shoot requires green|yellow|red
    idempotency_key: str | None = None


    @model_validator(mode="after")
    def _shoot_speed_required(self):
        if self.mode == "shoot":
            if self.speed_level not in ("green","yellow","red"):
                raise ValueError("speed_level required for shoot: green|yellow|red")
        return self

class PenaltyPlayOut(BaseModel):
    """Натиҷаи як давр — ҳама аз сервер (фронт онро танҳо нишон медиҳад)."""

    round_id: int
    mode: str
    result: str  # win / loss
    # Оё ин натиҷа «ГОЛ» аст? (shoot: гол = бурд, defend: гол = бохт)
    goal: bool
    zone: int
    bot_zone: int
    keeper_zone: int = 0
    x: float = 0.5
    y: float = 0.5
    speed: float | str = 0.0
    speed_level: int = 0
    outcome: str | None = None
    miss_reason: str | None = None
    ball: dict | None = None
    keeper: dict | None = None
    bet: Decimal
    coefficient: Decimal
    payout: Decimal
    balance: Decimal


class PenaltyRoundOut(BaseModel):
    """Як сатри таърихи даврҳо (барои корбар)."""

    id: int
    mode: str
    result: str
    bet: Decimal
    zone: int
    bot_zone: int
    coefficient: Decimal
    payout: Decimal
    created_at: datetime


# =====================================================================
# 🤺 ДУЭЛ 1v1 (Фаза 2 — API)
# =====================================================================


class DuelCreateIn(BaseModel):
    """Сохтани дуэл — танҳо стейк (5/10/50/100/500 сомонӣ)."""

    stake_tjs: Decimal = Field(gt=0, allow_inf_nan=False)


class DuelChooseIn(BaseModel):
    """Интихоби пинҳони раунд: тирифтари aim+power, дарвозабон dive.

    Фронт метавонад ҳамаи майдонҳоро фиристад — сервис танҳо майдонҳои
    НАВБАТИ ХУДРО мегирад (раунд навбатан аст). Санҷиши ҳудуд дар ҷои худ.
    """

    aim_x: float | None = Field(default=None, ge=0.0, le=1.0, allow_inf_nan=False)
    aim_y: float | None = Field(default=None, ge=0.0, le=1.0, allow_inf_nan=False)
    power: int | None = Field(default=None, ge=1, le=5)
    dive_x: float | None = Field(default=None, ge=0.0, le=1.0, allow_inf_nan=False)
    dive_y: float | None = Field(default=None, ge=0.0, le=1.0, allow_inf_nan=False)
    idempotency_key: str | None = Field(default=None, max_length=64)


class DuelScoreOut(BaseModel):
    """Ҳисоби голҳо: A = эълонкунанда, B = қабулкунанда."""

    a: int = 0
    b: int = 0


class DuelStateOut(BaseModel):
    """Ҳолати дуэль барои ЯК бозигар (polling 1 с).

    ⛔ Интихоби пинҳони қаблан воридшуда ҲЕҶ ГОҲ дар ин ҷо намеравад —
    танҳо `my_choice` (хоиши худ) ва `last_kick` (лагги қаблан ҳалшуда).
    """

    duel_id: int
    status: str
    invite_code: str | None = None
    stake_tjs: Decimal
    player_a_id: int
    player_b_id: int | None = None
    kicks_taken: int = 0
    round_num: int = 0
    sudden_death: bool = False
    score: DuelScoreOut = DuelScoreOut()
    shooter_id: int | None = None
    defender_id: int | None = None
    my_role: str | None = None  # shooter | defender | None
    my_choice_submitted: bool = False
    opponent_choice_submitted: bool = False
    my_choice: dict | None = None
    deadline: str | None = None  # ISO-вакти охири интихоб (15 с)
    last_kick: dict | None = None
    winner_id: int | None = None
    finished: bool = False
    payout_paid: bool = False
    forfeit: dict | None = None  # танҳо ҳангоми тағйирёфта


class DuelResultOut(BaseModel):
    """Натиҷаи пардохт/тағйирёфта (барои экранаи натиҷа)."""

    cancelled: bool = False  # эълони беқабул бекор шуд (пули банд нашудааст)
    forfeit: bool = False
    loser_id: int | None = None
    already_paid: bool = False
    winner_id: int | None = None
    pot: Decimal = Decimal("0")
    commission: Decimal = Decimal("0")
    payout: Decimal = Decimal("0")


# =====================================================================
# 🛠️ АДМИН — ТАНГА
# =====================================================================


class AdminCoinsGrant(BaseModel):
    """Админ ба корбар танга илова мекунад (бо сабаби возеҳ)."""

    user_id: int
    amount: int = Field(gt=0, le=1_000_000, description="Тангаи иловашаванда")
    reason: str | None = Field(default=None, max_length=255)


class CoinsGrantOut(BaseModel):
    """Ҷавоби иловакунии танга аз ҷониби админ."""

    user_id: int
    coins: int
    granted: int


class AdminUserOut(BaseModel):
    """Корбар дар панели Admin бо баланси ҷорӣ."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    phone: str | None = None
    username: str | None = None
    full_name: str | None = None
    language: str = "tj"
    is_admin: bool = False
    balance: Decimal
    orders_count: int = 0
    # 🎁 Ҷамъи бонусҳои пур кардани гирифтаи корбар (credited)
    total_bonus: Decimal = Decimal("0")
    created_at: datetime


class PaymentInitOut(BaseModel):
    order_id: int
    status: str
    payment_url: str | None = None
    invoice_id: str | None = None
    amount_tjs: Decimal
    message: str = ""
    # 🎫 Токени дастрасӣ барои мизоҷи БЕ ВУРУД (дархостҳои /orders/{id})
    access_token: str | None = None


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    amount_tjs: Decimal
    player_id: str
    # 🏷️ Ник-и снепшот: ҳангоми фармоиш гирифташуда (боқимонда тағйир намешавад)
    player_nickname: str | None = None
    # 🌍 Минтақаи интихобшуда (барои иҷро дар FireLoot)
    region: str = ""
    payment_method: str
    dc_payment_url: str | None = None
    created_at: datetime
    game_name: str = ""
    # 🎮 Слаг + логотипи бозӣ — барои иконкаи бозӣ дар корти фармоиш
    game_slug: str = ""
    image_url: str | None = None
    product_name: str = ""
    # 🧾 Чеки пардохт
    receipt_file: str | None = None
    receipt_text: str | None = None
    # 💳 Маълумоти пардохти берунӣ (линк + рақами корта)
    payment_link: str | None = None
    payment_card: str | None = None
    payment_phone: str | None = None


# =====================================================================
# 🎮 ID-ҲОИ БОЗИИ КОРБАР («IDҳои бозии ман»)
# =====================================================================


class GameIdGameOut(BaseModel):
    """Объекти бозӣ дар ответи GET /game-ids (азвал бе расм, барои як бор тамом кардан)."""

    id: int
    slug: str
    name: str
    emoji: str = ""
    currency: str = ""
    image_url: str | None = None
    player_id_label: str = "Player ID"


class GameIdOut(BaseModel):
    """Дарозии як ID-и бозӣ корбар: IDи бозӣ + ник + маълумоти бозӣ."""

    id: int
    game: GameIdGameOut
    game_id: str
    nickname: str | None = None
    created_at: datetime
    updated_at: datetime | None = None


class GameIdCreate(BaseModel):
    """Сохтани нави ID-и бозӣ нова: бозӣ + IDи воқеии интихобшуда (+ ник, ихтиёрӣ)."""

    game_slug: str = Field(min_length=1, max_length=64)
    game_id: str = Field(min_length=2, max_length=64)
    nickname: str | None = Field(default=None, max_length=64)

    @field_validator("game_slug", mode="before")
    @classmethod
    def _trim_game_slug(cls, v):
        if v is None:
            return ""
        return clean_external_id(v) or ""

    @field_validator("game_id", mode="before")
    @classmethod
    def _trim_game_id(cls, v):
        return clean_external_id(v)

    @field_validator("nickname", mode="before")
    @classmethod
    def _trim_nickname(cls, v):
        return clean_nickname(v)


class GameIdUpdate(BaseModel):
    """Ивазкунии ники ID-и бозӣ. `nickname=None` — хориҷ кардани ник (PATCH)."""

    nickname: str | None = Field(default=None, max_length=64)

    @field_validator("nickname", mode="before")
    @classmethod
    def _trim_nickname(cls, v):
        return clean_nickname(v)


class ReceiptSubmit(BaseModel):
    """Корбар чеки пардохтро мефиристад."""

    text: str | None = Field(default=None, max_length=512)


# =====================================================================
# 🔍 ЛОГИНИ PLAYER ID / НИК
# =====================================================================


class PlayerLookupRequest(BaseModel):
    """Запрос на поиск ника по Player ID."""

    uid: str = Field(min_length=3, max_length=64, description="Player ID / UID")


class PlayerLookupResponse(BaseModel):
    """Ответ с найденным ником."""

    found: bool
    uid: str
    game: str
    nickname: str = ""
    region: str = ""
    message: str = ""


# =====================================================================
# 🛠️ АДМИН
# =====================================================================


class AdminStats(BaseModel):
    orders_total: int
    orders_today: int
    orders_pending: int
    orders_paid: int
    orders_delivered: int
    orders_failed: int
    revenue_total_tjs: float
    revenue_today_tjs: float
    users_total: int
    games_active: int


# =====================================================================
# 🔄 ИМПОРТИ МАЪЛОМОТ АЗ БОТИ TELEGRAM
# =====================================================================


class BotImportReport(BaseModel):
    """Натиҷаи импорти маълумот аз боти Telegram."""

    ok: bool
    error: str | None = None
    prices: int = 0
    price_fixed: int = 0
    users: int = 0
    orders: int = 0
    skipped: int = 0


class AdminOrderUpdate(BaseModel):
    status: str
    transaction_id: str | None = None


class GameUpsert(BaseModel):
    slug: str
    name_tj: str
    name_ru: str = ""
    name_en: str = ""
    name_uz: str = ""
    emoji: str = "🎮"
    currency_tj: str = "алмос"
    currency_ru: str = ""
    currency_en: str = ""
    currency_uz: str = ""
    requires_player_id: bool = True
    player_id_label_tj: str = "Player ID"
    player_id_label_ru: str = ""
    player_id_label_en: str = ""
    player_id_label_uz: str = ""
    image_url: str | None = None
    image_pad: int = 0
    is_active: bool = True
    sort_order: int = 0


class GameUpdate(BaseModel):
    """✏️ Соҳиб 03.12.2026 — ислоҳи бозӣ аз панели admin (PATCH).

    Ҳамаи майдонҳо ихтиёрӣ: танҳо онҳое, ки мефиристед, дигар мешаванд.
    `exclude_none=True` дар backend — `null` маънои "тағйир надодан" дорад,
    то як тугмаи идора кардан тамоми бозиро "пок" накунад.
    """

    name_tj: str | None = None
    name_ru: str | None = None
    name_en: str | None = None
    name_uz: str | None = None
    emoji: str | None = None
    currency_tj: str | None = None
    requires_player_id: bool | None = None
    player_id_label_tj: str | None = None
    image_url: str | None = None
    image_pad: int | None = None
    # 🔴 Фаъол/хомӯш — ҳамон чизе, ки соҳиб хост: "хомӯш → бозӣ нест шавад"
    is_active: bool | None = None
    sort_order: int | None = None


class ProductUpsert(BaseModel):
    game_id: int
    name_tj: str
    name_ru: str = ""
    name_en: str = ""
    name_uz: str = ""
    price_tjs: Decimal = Field(gt=0)
    # 💲 Нархи харид = BDT/$ × курс (мисли FireLoot fill-costs — барои фоида)
    cost_tjs: Decimal = Field(default=Decimal("0"), ge=0)
    amount: int = 0
    is_active: bool = True
    is_popular: bool = False
    sort_order: int = 0
    # 🌍 Минтақаи ин баста ("" = барои ҳама / бозии якминтақаӣ)
    region: str = ""
    # 🎯 Leak Studio: провайдер + навъ + идентификатори баста (sku)
    #    ("" = FireLoot/дастӣ — рафтори пешин бетағйир)
    provider: str = ""
    ls_kind: str = ""
    sku: str = ""


class ProductUpdate(BaseModel):
    name_tj: str | None = None
    name_ru: str | None = None
    name_en: str | None = None
    name_uz: str | None = None
    price_tjs: Decimal | None = Field(default=None, gt=0)
    # 💲 Нархи харид (0 = пок кардан / ворид нашудааст)
    cost_tjs: Decimal | None = Field(default=None, ge=0)
    amount: int | None = None
    is_active: bool | None = None
    is_popular: bool | None = None
    sort_order: int | None = None
    region: str | None = None
    # 🎯 Leak Studio: провайдер/навъ/sku (барои ивази маҳсулоти мавҷуд)
    provider: str | None = None
    ls_kind: str | None = None
    sku: str | None = None


# =====================================================================
# 💳 ДАРХОСТҲОИ ПУР КАРДАНИ БАЛАНС (чек → тасдиқи админ)
# =====================================================================


class TopupOut(BaseModel):
    """Дархости пур кардан (бинанда — худи корбар)."""

    id: int
    amount_tjs: Decimal
    status: str
    receipt_file: str | None = None
    receipt_deadline: datetime | None = None
    dc_ref: str | None = None
    dc_payment_url: str | None = None
    created_at: datetime
    decided_at: datetime | None = None


class AdminTopupOut(TopupOut):
    """Дархост барои админ + маълумоти корбар."""

    user_id: int | None = None
    user_phone: str | None = None
    user_name: str | None = None


class TopupDecideOut(BaseModel):
    """Ҷавоби қабул/радкунии дархост."""

    id: int
    status: str


class TopupPrepareIn(BaseModel):
    """Омодасозии пардохт: танҳо маблағ."""

    amount: str


class TopupPrepareOut(BaseModel):
    """Ҷавоб: линки пардохти DC City + мӯҳлати фиристодани чек."""

    id: int
    amount_tjs: Decimal
    payment_url: str
    receipt_deadline: datetime

# =====================================================================
# 💰 НАРХҲОИ ШАХСӢИ КОРБАРОН (admin panel — таъини соҳиб, 17.11.2026)
# =====================================================================


class UserPriceItem(BaseModel):
    """Сатри admin panel: НАРХИ КӯҲНА (умумӣ) + НАРХИ ШАХСӢ (нав)."""

    product_id: int
    game_id: int
    game_slug: str
    game_name: str
    game_image_url: str | None = None
    name: str
    amount: int
    base_price_tjs: Decimal
    custom_price_tjs: Decimal | None = None


class UserPriceSet(BaseModel):
    """Нархи шахсии нав. Баробари нархи кӯҳна → сатр нест мешавад."""

    price_tjs: Decimal = Field(gt=0, le=1_000_000)


# =====================================================================
# 🕵️ ТАФСИЛОТИ КОРБАР / МАҲСУЛОТ (танҳо админ)
# =====================================================================


class TrafficOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    referral_code: str | None = None
    channel: str = "—"
    country: str | None = None
    city: str | None = None
    device: str | None = None
    browser: str | None = None
    ip_masked: str | None = None
    created_at: datetime | None = None


class UserPurchaseOut(BaseModel):
    """Як хариди корбар (номи маҳсулот + нарх + сана + ҳолат)."""

    id: int
    product_name: str
    game_name: str
    price_tjs: Decimal
    created_at: datetime
    status: str


class UserDetailsOut(BaseModel):
    """Маълумоти кушодашудаи корбар (бо саҳифабандӣ)."""

    total_sum_tjs: Decimal = Decimal("0.00")
    purchases_total: int = 0
    purchases: list[UserPurchaseOut] = []
    traffic: TrafficOut | None = None


class ProductBuyerOut(BaseModel):
    """Харидори маҳсулот (телефон пинҳон)."""

    user_id: int
    name: str
    phone_masked: str
    # 🔓 Танҳо админ мебинад (endpoint бо require_admin ҳифз шудааст)
    phone: str | None = None
    created_at: datetime
    price_tjs: Decimal
    status: str


class ProductBuyersOut(BaseModel):
    buyers_total: int = 0
    buyers: list[ProductBuyerOut] = []


class LoginBlockOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    phone_masked: str
    ip_masked: str
    endpoint: str
    retry_after: int
    created_at: datetime
