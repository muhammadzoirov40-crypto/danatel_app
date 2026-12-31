"""Моделии ҷадвалҳои датабес."""
from datetime import date, datetime
from app.time import utcnow
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Float,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

# =====================================================================
# 🧑 КОРБАРОН
# =====================================================================


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    telegram_id: Mapped[str | None] = mapped_column(String(32), unique=True, index=True)
    # 📱 Вуруди оддӣ ( телефон + парол )
    phone: Mapped[str | None] = mapped_column(String(32), unique=True, index=True)
    # 📧 Имола / Email — барои огоҳисозни дохилӣ
    email: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, server_default=text("false"))
    password_hash: Mapped[str | None] = mapped_column(String(255))
    username: Mapped[str | None] = mapped_column(String(64))
    full_name: Mapped[str | None] = mapped_column(String(128))
    avatar_url: Mapped[str | None] = mapped_column(String(512))
    language: Mapped[str] = mapped_column(String(5), default="tj")
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)

    # 🔐 Насби токен: ҳангоми ивазкунии парол ин рақам зиёд мешавад
    # → ҲАМАИ токенҳои пешин фавран беэътибор мешаванд (бе race-и вақт).
    # Токени нав ҳамон `tv`-ро дорад → кор мекунад.
    token_version: Mapped[int] = mapped_column(
        Integer, default=0, nullable=False, server_default="0"
    )

    # 💰 БАЛАНС ( Decimal барои дақиқии пул )
    balance: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False, server_default="0"
    )

    # 🪙 PERS COINS — тангаҳои дохилӣ (100 танга = 1 сомонӣ).
    #    Тангаҳо ТАНОБО аз бекенд ҷорӣ мешаванд: cashback, даъват, админ,
    #    иваз ба баланс. Фронт ҲЕҶ ГОҲ маблағ намегӯяд.
    coins: Mapped[int] = mapped_column(
        Integer, default=0, nullable=False, server_default="0"
    )

    # 🔗 ДАЪВАТ — коди шахсии даъват + кӣ ин корбарро даъват кард
    referral_code: Mapped[str | None] = mapped_column(
        String(12), unique=True, index=True
    )
    # ⚠️ Бе FK-и сахт: сутунҳои кӯҳна бо ALTER илова мешаванд (database.py)
    referred_by_id: Mapped[int | None] = mapped_column(
        Integer, index=True, nullable=True
    )

    # 🎮 Бозии интихобшудаи корбар (саҳифаи Чарх — пеш аз гардиш)
    favorite_game: Mapped[str | None] = mapped_column(
        String(64), nullable=True, default=None
    )

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    orders: Mapped[list["Order"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        foreign_keys="Order.user_id",
    )
    game_ids: Mapped[list["GameId"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    transactions: Mapped[list["BalanceTransaction"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        # ⚠️ Ду FK ба users ҳаст (user_id + admin_id) → бояд возеҳ нишон диҳем
        foreign_keys="BalanceTransaction.user_id",
    )

    @property
    def balance_float(self) -> float:
        return float(self.balance or 0)


class AuthIdentity(Base):
    """Усули вориди тасдиқшудаи корбар (email/OAuth/Telegram)."""

    __tablename__ = "auth_identities"
    __table_args__ = (UniqueConstraint("provider", "provider_user_id", name="uq_auth_identity_provider_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    provider_user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)


class EmailLoginChallenge(Base):
    """Коди якдафъаина: танҳо hash нигоҳ дошта мешавад."""

    __tablename__ = "email_login_challenges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    ip_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)


class TelegramAuthReplay(Base):
    """Қимати hash-и Telegram барои рад кардани такрори як payload."""

    __tablename__ = "telegram_auth_replays"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    payload_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class BalanceTransactionKind:
    """Навъи тағйироти баланс."""

    CREDIT = "credit"      # ➕ илова аз ҷониби Admin
    DEBIT = "debit"        # ➖ буриш ҳангоми донат
    REFUND = "refund"      # 🔄 баргардонидани пул
    BONUS = "bonus"        # 🎁 бонуси рӯзонаи харид (система, бе админ)

    ALL = [CREDIT, DEBIT, REFUND, BONUS]


class BalanceTransaction(Base):
    """
    📜 Таърихи ҳамаи тағйироти баланс.

    Ҳар як сатр = як амалиёт: User, маблағ, сана, Admin, сабаб.
    Баланси ҷорӣ дар users.balance нигоҳ дошта мешавад,
    ин ҷадвал танҳо барои таърих/ҳисобот аст.
    """

    __tablename__ = "balance_transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # ⬅️ Аз ҷониби кӣ: Admin-и иҷокунанда (холӣ = худи система/User)
    admin_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )

    kind: Mapped[str] = mapped_column(String(16), index=True)  # credit / debit / refund
    # Маблағ бо аломат: + илова, - буриш
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    # Баланс ПАС аз ин амалиёт
    balance_after: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)

    # Сабаби тағйирот
    reason: Mapped[str | None] = mapped_column(Text)
    # Истинод ба фармоиш (ҳангоми донат)
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("orders.id", ondelete="SET NULL"), index=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), index=True
    )

    user: Mapped["User"] = relationship(foreign_keys=[user_id], back_populates="transactions")
    admin: Mapped["User | None"] = relationship(foreign_keys=[admin_id])


# =====================================================================
# 🪙 PERS COINS — ТАРИХИ ТАНГАҲО
# =====================================================================


class CoinTransactionKind:
    """Навъи тағйироти тангаҳо."""

    CASHBACK = "cashback"              # ➕ аз фармоиши иҷрочуда
    REFERRAL = "referral"              # ➕ даъвати дӯст
    REFERRAL_WELCOME = "referral_welcome"  # ➕ бонуси дӯсти нав
    ADMIN_GRANT = "admin_grant"        # ➕ аз ҷониби админ
    EXCHANGE = "exchange"              # ➖ иваз ба баланс (100 → 1 сомонӣ)
    EXCHANGE_IN = "exchange_in"        # ➕ ивази баланс ба танга (1 сомонӣ → 5 танга)
    SPIN = "spin"                      # ➖ хароҷоти гардиши чарх
    SPIN_REWARD = "spin_reward"        # ➕ ғолиби гардиши чарх

    ALL = [
        CASHBACK, REFERRAL, REFERRAL_WELCOME,
        ADMIN_GRANT, EXCHANGE, EXCHANGE_IN, SPIN, SPIN_REWARD,
    ]


class CoinTransaction(Base):
    """
    🪙 Таърихи ҳамаи тағйироти тангаҳо (Pers Coins).

    Ҳар як сатр = як амалиёт: корбар, миқдор, навъ, сабаб,
    тангаҳои монда ПАС аз амалиёт ва сана.
    Таърих беҳри аудит аст — тангаҳои ҷорӣ дар users.coins.
    """

    __tablename__ = "coin_transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # Навъ: cashback / referral / exchange / ...
    kind: Mapped[str] = mapped_column(String(24), index=True)
    # Миқдор бо аломат: + илова, - буриш
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    # Тангаҳои монда ПАС аз ин амалиёт
    coins_after: Mapped[int] = mapped_column(Integer, nullable=False)
    # Сабаби тағйирот (забони оддӣ)
    reason: Mapped[str | None] = mapped_column(Text)
    # Истинод ба фармоиш (барои cashback)
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("orders.id", ondelete="SET NULL"), index=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), index=True
    )

    user: Mapped["User"] = relationship(foreign_keys=[user_id])


# =====================================================================
# 🎮 БОЗИҲО
# =====================================================================


class Game(Base):
    __tablename__ = "games"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    # Номҳо ба 4 забон
    name_tj: Mapped[str] = mapped_column(String(128))
    name_ru: Mapped[str] = mapped_column(String(128), default="")
    name_en: Mapped[str] = mapped_column(String(128), default="")
    name_uz: Mapped[str] = mapped_column(String(128), default="")
    emoji: Mapped[str] = mapped_column(String(16), default="🎮")
    currency_tj: Mapped[str] = mapped_column(String(32), default="алмос")
    currency_ru: Mapped[str] = mapped_column(String(32), default="")
    currency_en: Mapped[str] = mapped_column(String(32), default="")
    currency_uz: Mapped[str] = mapped_column(String(32), default="")
    # Рӯйхати ID: бозӣ ID-ро талаб мекунад ё не
    requires_player_id: Mapped[bool] = mapped_column(Boolean, default=True)
    player_id_label_tj: Mapped[str] = mapped_column(String(64), default="Player ID")
    player_id_label_ru: Mapped[str] = mapped_column(String(64), default="")
    player_id_label_en: Mapped[str] = mapped_column(String(64), default="")
    player_id_label_uz: Mapped[str] = mapped_column(String(64), default="")
    image_url: Mapped[str | None] = mapped_column(String(512))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    # Фазои дохилӣ барои лого (px) — баъзе расмҳо васеъ ҳастанд
    image_pad: Mapped[int] = mapped_column(Integer, default=0)
    # 📈 Наценкаи инфиродӣ барои бозӣ (%) — NULL = аз умумӣ истифода шавад
    markup_percent: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)

    products: Mapped[list["Product"]] = relationship(
        back_populates="game", cascade="all, delete-orphan", order_by="Product.sort_order"
    )
    supplier_links: Mapped[list["GameSupplier"]] = relationship(
        back_populates="game", cascade="all, delete-orphan", order_by="GameSupplier.priority"
    )

    def get_name(self, lang: str = "tj") -> str:
        return getattr(self, f"name_{lang}", None) or self.name_tj

    def get_currency(self, lang: str = "tj") -> str:
        return getattr(self, f"currency_{lang}", None) or self.currency_tj

    def get_player_label(self, lang: str = "tj") -> str:
        return getattr(self, f"player_id_label_{lang}", None) or self.player_id_label_tj


# =====================================================================
# 💎 МАҲСУЛОТ (НАРХҲО)
# =====================================================================


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), index=True)
    # Номи маҳсулот ба 4 забон
    name_tj: Mapped[str] = mapped_column(String(128))
    name_ru: Mapped[str] = mapped_column(String(128), default="")
    name_en: Mapped[str] = mapped_column(String(128), default="")
    name_uz: Mapped[str] = mapped_column(String(128), default="")
    # Нарх ТАНО бо сомонӣ (TJS) — ҳамчун роҳнамо
    price_tjs: Mapped[float] = mapped_column(Numeric(12, 2))
    # 💲 Нархи харид (FireLoot, TJS) — барои ҳисоби ФОИДА.
    #    0 = ворид нашудааст. Миграцияи худкори database.py сутунро илова мекунад.
    cost_tjs: Mapped[float] = mapped_column(
        Numeric(12, 2), default=0, server_default=text("0")
    )
    # Миқдори аслӣ дар дохили бозӣ
    amount: Mapped[int] = mapped_column(Integer, default=0)
    # Нарх дар сомонӣ барои ҳисоб (захира)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_popular: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    # Минтақаи ин баста (FireLoot): "CIS", "BANGLADESH", "MLBB RUSSIA" …
    # "" = маҳсулоти дастии админ / бозии якминтақаӣ — дар ҳама минтақа нишон дода мешавад.
    # ⚠️ text("''") — SQLAlchemy рақами рӯйхатиро иқтибос илова мекард ("" 2-алифбо мешуд!)
    region: Mapped[str] = mapped_column(String(32), default="", server_default=text("''"))
    # Калиди каталоги FireLoot (барои ҳамоҳангсозии худкор; "" = дастӣ)
    sku: Mapped[str] = mapped_column(String(64), default="", server_default=text("''"))
    # 🎯 Провайдери иҷро (талаби соҳиб 20.11.2026): "" = FireLoot (пешфарз),
    #    "leakstudio" = Leak Studio BD (лайкҳо/авто-лайк). Автомигратсия:
    #    database._ensure_missing_columns сутунро дар ҷадвали мавҷуда илова мекунад.
    provider: Mapped[str] = mapped_column(
        String(24), default="", server_default=text("''")
    )
    # 🎯 Навъи маҳсулоти Leak Studio: likes | auto_likes | diamonds | levelup | indonesia
    #    (танҳо likes/auto_likes дар UI истифода мешавад; боқӣ дар client мавҷуд).
    ls_kind: Mapped[str] = mapped_column(
        String(16), default="", server_default=text("''")
    )
    # 💠 Нархи охирини ALU ($) барои ин баста — барои ҳамоҳангсозии худкор:
    #    NULL = ҳанӯз синхрон нашуда (баъди синхрони аввал нархи дастӣ
    #    ДАСТӢ ғайр намешавад), қиммати дигар → нархи ALU иваз шудааст
    #    → нархи мо аз рӯи қоидаи интихобшуда нав мешавад.
    #    Автомиграция: database._ensure_missing_columns сутуро илова мекунад.
    alu_usd: Mapped[float | None] = mapped_column(Numeric(12, 4), nullable=True)
    # 📈 Наценкаи инфиродӣ барои маҳсулот (%) — NULL = аз бозӣ/умумӣ
    markup_percent: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)

    game: Mapped["Game"] = relationship(back_populates="products")

    def get_name(self, lang: str = "tj") -> str:
        return getattr(self, f"name_{lang}", None) or self.name_tj


class GameSupplier(Base):
    """Афзалияти манбаъ барои намоиши админ.

    Ин ҷадвал интихоби манбаъро нигоҳ медорад, вале худ аз худ ҳеҷ маҳсулот,
    нарх ё масири фармоишро тағйир намедиҳад. Агар барои бозӣ сабт набошад,
    манбаъ аз ``products.provider`` ба таври мутобиқшаванда муайян мешавад.
    """

    __tablename__ = "game_suppliers"
    __table_args__ = (
        UniqueConstraint("game_id", "supplier_id", name="uq_game_suppliers_game_supplier"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    game_id: Mapped[int] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), index=True, nullable=False
    )
    supplier_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    priority: Mapped[int] = mapped_column(Integer, default=1, nullable=False, server_default="1")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), nullable=False
    )

    game: Mapped["Game"] = relationship(back_populates="supplier_links")


class ProviderSetting(Base):
    """Ҳолати доимии фаъол/хомӯш будани API-и таъминкунандаи бозӣ.

    Ин ҷадвал ба маҳсулот ва пайвастҳои бозӣ даст намерасонад. Набудани сатри
    таъминкунанда маънои `enabled=true` дорад, то насби мавҷуда бетағйир кор кунад.
    """

    __tablename__ = "provider_settings"
    __table_args__ = (
        UniqueConstraint("provider_id", name="uq_provider_settings_provider_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    provider_id: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False, server_default=text("true")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), nullable=False
    )


# =====================================================================
# 💰 НАРХИ ШАХСӢ (КОРБАР × МАҲСУЛОТ) — таъини админ
# =====================================================================


class UserProductPrice(Base):
    """Нархи шахсии ЯК корбар барои ЯК маҳсулот (талаби соҳиб 17.11.2026).

    Дар admin panel таъин мешавад: «нархи кӯҳна» = products.price_tjs
    (умумӣ), «нархи нав» = ин сатр. Ҳеҷ сатр = корбар ҳамон нархи
    умумиро мепардозад.

    ⚠️ Фармоиш ҳангоми сохтан ҳамин нархи самаранӣ дар
       `order.amount_tjs` мегирад → дарвозаҳои тасдиқи пардохт
       (dc-push / чек / баланс) БЕ ТАҒЙИРИ МАНТИҚ кор мекунанд.
    """

    __tablename__ = "user_product_prices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    price_tjs: Mapped[float] = mapped_column(Numeric(12, 2))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, onupdate=utcnow
    )

    __table_args__ = (
        UniqueConstraint("user_id", "product_id", name="uq_user_product_price"),
    )


# =====================================================================
# 📦 ФАРМОИШҲО
# =====================================================================


class OrderStatus:
    PENDING = "pending"          # ⏳ интизори пардохт
    CHECKING = "checking"        # 🧾 чек расид — интизори тасдиқи админ
    PAID = "paid"                # ✅ пардохт шуд
    DELIVERED = "delivered"      # 🎮 маҳсулот расид
    FAILED = "failed"            # ❌ ноком
    REFUNDED = "refunded"        # 💰 пул баргардонида шуд
    CANCELLED = "cancelled"      # 🚫 бекор шуд

    ALL = [PENDING, CHECKING, PAID, DELIVERED, FAILED, REFUNDED, CANCELLED]


class PaymentMethod:
    DC = "dc_wallet"        # 💳 Пардохти берунии DC Wallet (линк + чек)
    BALANCE = "balance"     # 💰 Аз баланси дохилӣ (ҳамён)
    ALL = [DC, BALANCE]


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    game_id: Mapped[int] = mapped_column(ForeignKey("games.id", ondelete="RESTRICT"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"))

    # Маълумоти фармоиш
    player_id: Mapped[str] = mapped_column(String(64))
    player_nickname: Mapped[str | None] = mapped_column(String(128))
    # 🌍 Минтақаи интихобшуда (FireLoot: CIS / BRAZIL / MLBB RUSSIA …).
    #    nullable + server_default → сутун дар ҷадвали пур аз фармоишҳо
    #    бе хато илова мешавад (мигратсияи худкори database.py).
    #    Ҳамаи хонишҳо `or ""` доранд → NULL бехатар аст.
    #    ⚠️ text("''") — String-literal бе иқтибоси дубара (сабаби баги `''`-и 2-алифбо).
    region: Mapped[str | None] = mapped_column(
        String(64), default="", server_default=text("''"), nullable=True
    )
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    # 🔢 Қисмҳои расида барои миқдори зиёда («N бор равонкун», 09.12.2026):
    #    quantity=3 → се дархости алоҳида бо id-и ягона (`ALU-<id>-2`,
    #    `order-<id>-2`), зеро providerҳо (ALU / FireLoot) параметри
    #    quantity НАДОРАНД. Фармоиш танҳо ҳангоми `parts_done == quantity`
    #    ба `delivered` мегузарад; қисми ноком → баргардони танҳо он қисм.
    parts_done: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0")
    )

    # Пул
    amount_tjs: Mapped[float] = mapped_column(Numeric(12, 2))

    # Пардохт
    payment_method: Mapped[str] = mapped_column(String(32), default=PaymentMethod.DC)
    status: Mapped[str] = mapped_column(String(24), default=OrderStatus.PENDING, index=True)

    # Калиди DC Wallet
    dc_invoice_id: Mapped[str | None] = mapped_column(String(128), index=True)
    dc_payment_url: Mapped[str | None] = mapped_column(String(512))
    transaction_id: Mapped[str | None] = mapped_column(String(128))

    # 🧾 Чеки пардохт (линк + чек) — корбар расм/матн мефиристад
    receipt_file: Mapped[str | None] = mapped_column(String(512))
    receipt_text: Mapped[str | None] = mapped_column(String(512))
    receipt_at: Mapped[datetime | None] = mapped_column(DateTime)

    # 🛡️ Идемпотентность — аз донати такрорӣ (дублировка) манъ мекунад
    client_token: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)

    # 🎫 Токени дастрасӣ ба фармоиш барои МИЗОҶИ БЕ ВУРУД (IDOR-муҳофизат).
    # Мизоҷи бе ҳисоб токенро мегирад ва ҳангоми дархост мефиристад.
    access_token: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)

    # Забони дархосткунанда
    language: Mapped[str] = mapped_column(String(5), default="tj")
    # Истинодҳои Telegram
    telegram_chat_id: Mapped[str | None] = mapped_column(String(32))

    # 🎮 Иҷрои худкори FireLoot (services/delivery.py):
    #    '' → танҳо пардохт шудааст (омодаи иҷро), 'WIP' → иҷро ҷараён дорад,
    #    'ref:<id>' → дар кори FireLoot, 'ERR:<code>' → ноком (бе кӯшиши дубра)
    fl_ref: Mapped[str] = mapped_column(
        String(64), default="", server_default=text("''")
    )

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    user: Mapped["User | None"] = relationship(back_populates="orders")
    game: Mapped["Game"] = relationship()
    product: Mapped["Product"] = relationship()

    @property
    def amount_float(self) -> float:
        return float(self.amount_tjs)


# =====================================================================
# 🎮 ID-ҲОИ БОЗИИ КОРБАР (профил / «IDҳои бозии ман»)
# =====================================================================


class GameId(Base):
    """ID-и бозӣ, ки корбар дар фармоишҳояш истифода мебарад.

    Ин ҷадвал аз фармоишҳо худкор пур мешавад (рӯи ҳамон player_id),
    то корбар ID-ҳои такрорӣ ва никҳои онҳоро дар як ҷо бинад.
    `nickname` ихтиёрӣ аст: ник метавонад аз lookup/фармоиш гирифта шавад
    ё дастӣ тағйир дода шавад. Дар фармоиш нусхаи ник (snapshot) мемонад.
    """

    __tablename__ = "game_ids"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    game_id: Mapped[int] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), index=True
    )
    # 📛 ID-и воқеии бозӣ (рақам/матн; баъзе бозиҳо zone дохил мекунанд)
    player_id: Mapped[str] = mapped_column(String(64))
    # 🏷️ Ник — ихтиёрӣ; дархости корбар: нишон додани ник дар корт
    nickname: Mapped[str | None] = mapped_column(String(64), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="game_ids")
    game: Mapped["Game"] = relationship()

    __table_args__ = (
        UniqueConstraint(
            "user_id", "game_id", "player_id", name="uq_game_ids_user_game_player"
        ),
    )


# =====================================================================
# ⭐ ОТЗЫВҲО (рейтинги воқеӣ — танҳо аз муштариёни бо фармоиш)
# =====================================================================


class Review(Base):
    __tablename__ = "reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # 🔗 Танҳо муштарие, ки фармоиши иҷрочуда дорад, метавонад нависад
    order_id: Mapped[int | None] = mapped_column(
        ForeignKey("orders.id", ondelete="SET NULL"), index=True
    )

    rating: Mapped[int] = mapped_column(Integer, default=5)  # 1..5
    text: Mapped[str] = mapped_column(Text)
    # Номи намоишӣ (аз профил, вале метавонад танқатӣ бошад)
    author_name: Mapped[str | None] = mapped_column(String(64))

    # 🛡️ Пеш аз намоиш дар саҳифа бояд админ тасдиқ кунад
    is_approved: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped["User"] = relationship()
    order: Mapped["Order | None"] = relationship()


# =====================================================================
# 📜 ЛОГИ АМАЛИЁТҲО (барои admin)
# =====================================================================


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    admin_id: Mapped[int | None] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(64))
    entity: Mapped[str] = mapped_column(String(64))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    details: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


# =====================================================================
# 🚫 ТОКЕНҲОИ БЕКОРШУДА (Logout / ивазкунии парол)
# =====================================================================


class RevokedToken(Base):
    """Рӯйхати токенҳои бекоршуда.

    `jti` — шиносноми токен (Logout).
    `user-all:<id>` — «ҲАМАИ токенҳои ин корбар бекоранд» (ивазкунии парол).
    """

    __tablename__ = "revoked_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    jti: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    user_id: Mapped[int | None] = mapped_column(Integer, index=True)
    reason: Mapped[str] = mapped_column(String(32), default="logout")
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


# =====================================================================
# 💳 ДАРХОСТҲОИ ПУР КАРДАНИ БАЛАНС (чек → тасдиқи админ / бот)
# =====================================================================


class BalanceRequestStatus:
    """Ҳолатҳои дархости пур кардани баланс."""

    AWAITING = "awaiting_receipt"  # пардохт карда шуд → чек дар давоми 1 дақиқа
    PENDING = "pending"            # чек расид → интизори тасдиқи админ
    APPROVED = "approved"          # тасдиқ → баланс + маблағ
    REJECTED = "rejected"          # рад
    REVERTED = "reverted"          # 🔄 возвратка → баланс − маблағ
    EXPIRED = "expired"            # вақти фиристодани чек гузашт


class BalanceRequest(Base):
    """Дархости корбар: «баланси манро пур кун» + чеки пардохт.

    Қабул (аз веб ё Telegram) → баланс худкор зиёд мешавад
    дар як transaction бо сабти таърих (wallet.credit_balance).
    """

    __tablename__ = "balance_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    amount_tjs: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    receipt_file: Mapped[str | None] = mapped_column(String(512))
    # Пардохти DC City: референс дар f3 + линк + мӯҳлати чек (1 дақиқа)
    dc_ref: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    dc_payment_url: Mapped[str | None] = mapped_column(String(512))
    receipt_deadline: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(
        String(16), default=BalanceRequestStatus.AWAITING, index=True
    )
    decided_by_id: Mapped[int | None] = mapped_column(Integer)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped["User | None"] = relationship(foreign_keys=[user_id])


# =====================================================================
# 😶 FACE AUTHENTICATION — маълумоти биометрӣ (рамзгузоришуда)
# =====================================================================


class FaceCredential(Base):
    """🔐 Вақтиномаи чеҳраи корбар (embedding-и рамзгузоришуда).

    • ТАНҲО vector-и 128-уҷаи (face-api.js) нигоҳ дошта мешавад —
      расм/видео ҲЕҶ ГОҲ ба сервер намефиристад ва дар DB нест.
    • `descriptor_enc` = AES-256-GCM (nonce 12 || ciphertext || tag):
      дар DB ҳамчун байтҳои беҳуда менамоянд.
    • Ҷадвали ягона барои ҳар корбар: `user_id` UNIQUE → танҳо як
      Face Credential фаъол (сабти дубра = навсозӣ).
    • `consent_at` = вақти розигии возеҳии корбар (талаби амниятӣ).
    """

    __tablename__ = "face_credentials"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True
    )
    descriptor_enc: Mapped[bytes] = mapped_column(LargeBinary)
    model_version: Mapped[str] = mapped_column(String(32), default="faceapi_v1")
    consent_at: Mapped[datetime] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    user: Mapped["User"] = relationship()


# =====================================================================
# ⚽ ПЕНАЛТИ — ЯК ДАВРИ БОЗИ (Фаза 3)
# =====================================================================


class PenaltyRound(Base):
    """
    ⚽ Як даври бозии «Пеналти» — барои аудит ва омор.

    Ҳар як сатр = як давр: корбар, режим, шарт, зонаи интихобии бозигар,
    зонаи интихобии сервер (дарвозабон/мушак), натиҷа, кэффициент,
    пардохт ва баланси ПАС аз давр. Натиҷа ТАНҲО дар сервер бо
    `secrets.randbelow` ҳисоб мешавад.
    """

    __tablename__ = "penalty_rounds"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # Режим: shoot = ман мезанам, defend = ман дарвозабон ҳифз мекунам
    mode: Mapped[str] = mapped_column(String(8), index=True)
    # Шарт дар сомонӣ
    bet: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    # Зонаи интихобии бозигар (0..5) ва зонаи сервер (0..5)
    zone: Mapped[int] = mapped_column(Integer, nullable=False)
    bot_zone: Mapped[int] = mapped_column(Integer, nullable=False)
    # Натиҷа: win / loss
    result: Mapped[str] = mapped_column(String(8), index=True)
    coefficient: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    # Пардохт (0 агар бохта бошад)
    payout: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    # Баланси ПАС аз давр
    balance_after: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    # free-aim shoot audit (nullable; defend/old rows stay valid)
    outcome: Mapped[str | None] = mapped_column(String(8))
    miss_reason: Mapped[str | None] = mapped_column(String(8))
    aim_x: Mapped[float | None] = mapped_column(Float)
    aim_y: Mapped[float | None] = mapped_column(Float)
    ball_x: Mapped[float | None] = mapped_column(Float)
    ball_y: Mapped[float | None] = mapped_column(Float)
    keeper_x: Mapped[float | None] = mapped_column(Float)
    keeper_y: Mapped[float | None] = mapped_column(Float)
    save_prob: Mapped[float | None] = mapped_column(Float)
    speed_level: Mapped[str | None] = mapped_column(String(8))
    # 🔁 Идемпотентсия (марҳилаи D): як калид = як давр барои ЯК корбар.
    #    NULL = дархости кӯҳна (бе калид) → ҳеҷ ҷустуҷӯ карда намешавад.
    idempotency_key: Mapped[str | None] = mapped_column(String(64), index=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), index=True
    )

    user: Mapped["User"] = relationship(foreign_keys=[user_id])


class UserTraffic(Base):
    """📍 Манбаи омадани корбар — маълумоти ҳадди ақал, бе IP-и хом.

    Сабт дар вазифаи заминави́ (Celery / asyncio) анҷом мешавад, то
    қайд/вуруд тез бошад. IP танҳо дар шакли пинҳоншуда нигоҳ дошта мешавад.
    """

    __tablename__ = "user_traffic"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, unique=True
    )
    # 🔗 Коди даъват ( танҳо код, на URL-и пурра )
    referral_code: Mapped[str | None] = mapped_column(String(16))
    # invite / telegram / instagram / direct / other
    channel: Mapped[str] = mapped_column(
        String(16), default="other", server_default=text("'other'")
    )
    country: Mapped[str | None] = mapped_column(String(64))
    city: Mapped[str | None] = mapped_column(String(64))
    device: Mapped[str | None] = mapped_column(String(48))
    browser: Mapped[str | None] = mapped_column(String(48))
    # Масалан: "37.27.245.xxx" — ҳеҷ гоҳ IP-и пурра нест
    ip_masked: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )


class LoginBlockLog(Base):
    """🚫 Кӯшишҳои басташуда — барои панели админ (бе маълумоти ҳассос)."""

    __tablename__ = "login_block_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    phone_masked: Mapped[str] = mapped_column(String(32))
    ip_masked: Mapped[str] = mapped_column(String(64))
    endpoint: Mapped[str] = mapped_column(String(24), default="login")
    retry_after: Mapped[int] = mapped_column(Integer, default=300)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), index=True
    )


class FaceChallenge(Base):
    """🎯 Чолиши лайвлес (liveness): якдафъаӣ + муҳлаташ кӯтоҳ.

    Ҳангоми вуруд/сабти чеҳра сервер тасодуфӣ як амал (чашм пузур /
    даҳон кушодан) медиҳад → фронт аз рӯйи landmarkҳо тасдиқ мекунад →
    ин `challenge_id` якдафъаӣ истифода мешавад (муқовимат аз replay):
    акс/видеои оддӣ амали тасодуфиро иҷро карда наметавонад.
    """

    __tablename__ = "face_challenges"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    action: Mapped[str] = mapped_column(String(16))  # blink / mouth
    ip: Mapped[str | None] = mapped_column(String(45))
    used: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)

# =====================================================================
# 🎁 БОНУСҲОИ РӮЗОНА (Daily Purchase Bonus)
# =====================================================================


class BonusTier(Base):
    """Сатҳи бонуси рӯзона — аз ҷониби админ танзим мешавад.

    Мисол: threshold=100 → bonus=10 (ҳангоми ҷамъи хариди рӯзона
    ба 100 расидан, 10 сомонӣ бонус дода мешавад).
    """

    __tablename__ = "bonus_tiers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # 💰 Пул ҳамеша NUMERIC/Decimal — ҲЕҘ ГОҲ float
    threshold_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    bonus_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true()
    )
    sort_order: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )

    claims: Mapped[list["DailyBonusClaim"]] = relationship(
        back_populates="tier", cascade="all, delete-orphan"
    )


class DailyBonusClaim(Base):
    """Бонуси додашуда: як сатҳ × як рӯз = якдафъаӣ.

    UNIQUE(user_id, tier_id, bonus_date) → бонус ҲЕҘ ГОҲ дубл намешавад
    (дӯ фармоишҳои ҳамзамон "paid" шудан беҳтарин мусобиқа намекунанд).
    """

    __tablename__ = "daily_bonus_claims"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "tier_id", "bonus_date",
            name="uq_daily_bonus_claim",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    tier_id: Mapped[int] = mapped_column(
        ForeignKey("bonus_tiers.id", ondelete="CASCADE"), index=True
    )
    # 📅 Санаи маҳаллии Душанбе (Asia/Dushanbe, UTC+5) дар шакли YYYY-MM-DD
    bonus_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    # 📸 SNAPSHOT: маблағи бонус ДАР ЛАҲЗАИ ДОДАН — тағйири минбаъдаи
    #    сатҳ аз рӯйи таърихи қаблӣ таъсир намерасонад
    amount_given: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )

    user: Mapped["User"] = relationship(foreign_keys=[user_id])
    tier: Mapped["BonusTier"] = relationship(
        foreign_keys=[tier_id], back_populates="claims"
    )


# =====================================================================
# 🎁 БОНУСИ ПУР КАРДАНИ БАЛАНС (Top-up Bonus)
# =====================================================================
# Қоида: 100 sm → +10 sm, 300 sm → +30 sm, 500 sm → +50 sm (10%).
# Сатҳҳо дар база ва аз ҷониби админ иваз мешаванд (Redis cache).


class TopupBonusTier(Base):
    """Сатҳи бонусии пур кардани баланс (min_amount → bonus_amount)."""

    __tablename__ = "topup_bonus_tiers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Ҳадди ақали пуркунии барои гирифтани бонус (sm)
    min_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    # Маблағи бонус (sm)
    bonus_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False, server_default=text("true")
    )
    sort_order: Mapped[int] = mapped_column(
        Integer, default=0, nullable=False, server_default="0"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )


class TopupBonusGrant(Base):
    """Дафтари бонуси додашуда (ledger).

    UNIQUE(balance_request_id) → бонус ҲЕҘ ГОҲ барои як дархост дубл
    намешавад (кӯшиши такрории callback / ду дархости ҳамзамон).
    """

    __tablename__ = "topup_bonus_grants"
    __table_args__ = (
        UniqueConstraint(
            "balance_request_id", name="uq_topup_bonus_grant_request"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    balance_request_id: Mapped[int] = mapped_column(
        ForeignKey("balance_requests.id", ondelete="CASCADE"), index=True
    )
    tier_id: Mapped[int | None] = mapped_column(
        ForeignKey("topup_bonus_tiers.id", ondelete="SET NULL"), index=True
    )
    # 📸 SNAPSHOT — тағйири сатҳи минбаъда таъсир намерасонад
    topup_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    bonus_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    # Баланс ПАС аз илова шудани пуркунӣ + бонус
    balance_after: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    # credited = дода шуд · reversed = боз гирифта шуд
    status: Mapped[str] = mapped_column(
        String(16), default="credited", nullable=False, server_default="credited"
    )
    # Минимуми вагер (пул баъди чанд харҷ кардан мебарояд) — иҷозати админ
    wager_required: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    wagered: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"),
        nullable=False, server_default="0",
    )
    admin_id: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), index=True
    )
    reversed_at: Mapped[datetime | None] = mapped_column(DateTime)
    reversed_by_id: Mapped[int | None] = mapped_column(Integer)

    user: Mapped["User"] = relationship(foreign_keys=[user_id])
    tier: Mapped["TopupBonusTier | None"] = relationship(
        foreign_keys=[tier_id]
    )


class TopupBonusSettings(Base):
    """Танзимоти умумии бонуси пур кардан (як сатр, id=1)."""

    __tablename__ = "topup_bonus_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Калиди умумии фаъолсозии тамоми система
    enabled: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False, server_default=text("false")
    )
    # "highest" = баландтарин сатҳи мувофиқ · "exact" = танҳо баробарӣ
    calc_mode: Mapped[str] = mapped_column(
        String(16), default="highest", nullable=False, server_default="highest"
    )
    # Танҳо барои ПУРКУНИИ АВВАЛ
    first_topup_only: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False, server_default=text("false")
    )
    # Маҳдудияти бонус дар рӯз / моҳ барои як корбар (sm, NULL = бе маҳдудият)
    daily_limit: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    monthly_limit: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    # Минимуми вагер пеш аз баровардани пули бонус (sm, NULL = хомӯш)
    min_wager: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    # Мӯҳлати аксия (NULL = ҳамеша)
    promo_start: Mapped[datetime | None] = mapped_column(DateTime)
    promo_end: Mapped[datetime | None] = mapped_column(DateTime)
    # Ҳангоми возвратка: бонус боз гирифта шавад (true) ё дар баланс монад
    reverse_on_refund: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False, server_default=text("true")
    )
    # Танҳо рӯзи ҳамоёбии 3-рӯзи пур кардан (UI tracker) — default=3
    summary_days: Mapped[int] = mapped_column(
        Integer, default=3, nullable=False, server_default=text("3")
    )
    # Маблағҳои зуд (chips) барои малии пуркардани баланс
    # (JSON: [10, 20, 50, 100, 300, 500]; NULL = пешфарзи ҳамон)
    quick_amounts: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )


class TopupBonusFreeze(Base):
    """Манъи бонус барои як корбар (муқоизаи анти-abuse)."""

    __tablename__ = "topup_bonus_freezes"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    frozen: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False, server_default=text("true")
    )
    reason: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )


class BonusSettings(Base):
    """🎁 app_settings for bonus — ONE row id=1. Integer diram (1 sm=100 diram)."""
    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    bonus_threshold_diram: Mapped[int] = mapped_column(Integer, default=10000, nullable=False, server_default=text("10000"))
    bonus_percent: Mapped[int] = mapped_column(Integer, default=10, nullable=False, server_default=text("10"))
    updated_at: Mapped[datetime | None] = mapped_column(DateTime)
    updated_by: Mapped[int | None] = mapped_column(Integer)


class BonusSettingsAudit(Base):
    """📜 audit log for every bonus-settings change."""
    __tablename__ = "bonus_settings_audit"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    who_id: Mapped[int | None] = mapped_column(Integer)
    when: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    old_threshold_diram: Mapped[int | None] = mapped_column(Integer)
    old_percent: Mapped[int | None] = mapped_column(Integer)
    new_threshold_diram: Mapped[int] = mapped_column(Integer)
    new_percent: Mapped[int] = mapped_column(Integer)
    ip: Mapped[str | None] = mapped_column(String(64))


# =====================================================================
# ⚙️ ТАНЗИМОТИ ҲАМОҲАНГСОЗИИ ALU (нарх, наценка, ҷадвал)
# =====================================================================


class MarkupHistory(Base):
    """Таърихи тағйироти наценка (global / game / product)."""

    __tablename__ = "markup_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scope: Mapped[str] = mapped_column(String(16), index=True)  # global|game|product
    scope_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    old_percent: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)
    new_percent: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)
    admin_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    note: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PricingRule(Base):
    """Қоидаи иерархии нархгузорӣ (provider → game → product).

    Сатрҳои ин ҷадвал конфигуратсияанд; худ аз худ нархи маҳсулотро дигар
    намекунанд. Татбиқ танҳо бо амали алоҳидаи админ иҷозат дода мешавад.
    """

    __tablename__ = "pricing_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    provider: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    game_id: Mapped[int | None] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), nullable=True, index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=True, index=True)
    purchase_currency: Mapped[str] = mapped_column(String(8), default="TJS", server_default=text("'TJS'"))
    exchange_rate: Mapped[float | None] = mapped_column(Numeric(14, 6), nullable=True)
    exchange_rate_source: Mapped[str] = mapped_column(String(32), default="manual", server_default=text("'manual'"))
    markup_percent: Mapped[float] = mapped_column(Numeric(8, 2), default=0, server_default=text("0"))
    markup_fixed_tjs: Mapped[float] = mapped_column(Numeric(12, 2), default=0, server_default=text("0"))
    rounding_step: Mapped[str] = mapped_column(String(8), default="0.01", server_default=text("'0.01'"))
    rounding_mode: Mapped[str] = mapped_column(String(12), default="nearest", server_default=text("'nearest'"))
    min_price_tjs: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    min_margin_percent: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)
    manual_price_tjs: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    manual_override: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    auto_mode: Mapped[str] = mapped_column(String(16), default="off", server_default=text("'off'"))
    schedule_minutes: Mapped[int] = mapped_column(Integer, default=60, server_default=text("60"))
    change_threshold_percent: Mapped[float] = mapped_column(Numeric(8, 2), default=20, server_default=text("20"))
    daily_apply_limit: Mapped[int] = mapped_column(Integer, default=1, server_default=text("1"))
    updated_by: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, onupdate=func.now())


class PricingChange(Base):
    """Журнали тағйири воқеии нарх барои rollback-и амали охирин."""

    __tablename__ = "pricing_changes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    batch_id: Mapped[str] = mapped_column(String(64), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    old_price_tjs: Mapped[float] = mapped_column(Numeric(12, 2))
    new_price_tjs: Mapped[float] = mapped_column(Numeric(12, 2))
    purchase_tjs: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    exchange_rate: Mapped[float | None] = mapped_column(Numeric(14, 6), nullable=True)
    reason: Mapped[str] = mapped_column(String(24), default="manual", server_default=text("'manual'"))
    rolled_back: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    admin_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PricingPending(Base):
    """Пешниҳоде, ки аз ҳадди муҳофизат гузаштааст ва тасдиқи админ мехоҳад."""

    __tablename__ = "pricing_pending"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    old_price_tjs: Mapped[float] = mapped_column(Numeric(12, 2))
    proposed_price_tjs: Mapped[float] = mapped_column(Numeric(12, 2))
    purchase_tjs: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    exchange_rate: Mapped[float | None] = mapped_column(Numeric(14, 6), nullable=True)
    reason: Mapped[str] = mapped_column(String(64), default="threshold", server_default=text("'threshold'"))
    status: Mapped[str] = mapped_column(String(16), default="pending", server_default=text("'pending'"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    resolved_by: Mapped[int | None] = mapped_column(Integer, nullable=True)


class AluSettings(Base):
    """Танзимоти ягона (як сатр, id=1) барои синхрони каталоги ALU.

    pricing_mode:
      * "preserve" — нархи ALU иваз шуд → нархи мо **тоҷир** мемонад
        (нархи ҷорӣ × нисбати нав) — ДАСТӢ иваз кардани нархҳо ҳифз мешавад.
      * "rate"     — price = ALU($) × retail_rate (формулаи оддӣ).
      * "markup"   — price = харид × (1 + markup_percent/100) + markup_fixed
        (наценкаи ФОИЗӢ ва ФИКСИРАВИДА).
    """

    __tablename__ = "alu_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # 💲 Курс: ALU $ → сомонӣ барои НАРХИ ХАРИД (пешфарз 11, ҳамон импорт)
    cost_rate: Mapped[float] = mapped_column(Numeric(12, 4), default=11.0, server_default=text("11"))
    # 💲 Курс: ALU $ → сомонӣ барои НАРХИ ФУРӮШ (только pricing_mode="rate")
    retail_rate: Mapped[float] = mapped_column(Numeric(12, 4), default=42.0, server_default=text("42"))
    # 📈 Наценка: ФОИЗ (%) ва ФИКС (сомонӣ барои як баста)
    markup_percent: Mapped[float] = mapped_column(Numeric(8, 2), default=0.0, server_default=text("0"))
    markup_fixed: Mapped[float] = mapped_column(Numeric(12, 2), default=0.0, server_default=text("0"))
    # 🎯 Қоидаи ҳисоби нархи фурӯш
    pricing_mode: Mapped[str] = mapped_column(String(16), default="preserve", server_default=text("'preserve'"))
    # 🕐 Ҷадвал: ҳар N соат синхрони худкор (0 = хомӯш)
    auto_sync_hours: Mapped[int] = mapped_column(Integer, default=6, server_default=text("6"))
    # ➕ Бастаҳои НАВ аз ALU ба каталог илова шаванд (бе дубликат — UNIQUE)
    # PostgreSQL барои сутуни BOOLEAN default-и рақамии `1`-ро қабул намекунад.
    # `true` ҳам дар PostgreSQL ва ҳам дар SQLite дуруст кор мекунад.
    add_new_packs: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    updated_at: Mapped[datetime | None] = mapped_column(DateTime)


# =====================================================================
# ❄️ ЗИМИСТОН — танзимоти мавзӯи зимистон (як сатр id=1)
# =====================================================================
class WinterSettings(Base):
    """❄️ ONE row id=1. Ҳамаи тағйирот танҳо аз панели идора.

    «Хомӯш» (enabled=0) → ҲАМАИ эффектҳо нест мешаванд: на барф,
    на шохаи барф, на услуби ях — ҳатто як осори боқимонда намемонад.
    """
    __tablename__ = "winter_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # 🎚️ асосӣ: фурӯзон / хомӯш
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # 🌨️ шиддати барф: low | medium | high
    snow_intensity: Mapped[str] = mapped_column(String(8), default="medium")
    # 🔵 андозаи зарраи барф: small | medium | large
    snow_size: Mapped[str] = mapped_column(String(8), default="medium", server_default=text("'medium'"))
    # 🐢 суръати афтодани барф: slow | medium | fast
    snow_speed: Mapped[str] = mapped_column(String(8), default="medium", server_default=text("'medium'"))
    # ⛰️ шохаи барф (snow cap) дар КОРТҲОИ МАҲСУЛОТ
    snow_caps: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    # 🎮 шохаи барф дар ПЛИТКАҲОИ БОЗИ (ҳар як плитка алоҳида)
    tile_caps: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    # 🧊 услуби яхдӯшта (frosty UI) — ларзиши сард дар рамзҳо
    icy_style: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    # 🌲 ларзишҳои ях (сосульки) дар поёни сарлавҳаи сайт
    icicles: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    # ⛰️ тухмипоҳандаи барф (сугробы) дар поёни саҳифа
    drifts: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    # ❄️ шохаи барф дар ТУГМАҲО ва чип/табҳо (дефект 1: зимистон-2)
    button_caps: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("1"))
    # 🧊 Лёд ва иней дар ПАНЕЛҲО: шохаи панел, инейи карточкаҳо,
    #    сосульки зери сарлавҳаҳо, «замёрзшее стекло» (зимистон-2)
    frost_panels: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("1"))
    # 📱 барф дар мобил — АЛОҲИДА аз компютер (таҳлили қаблӣ: дар мобил зиёд аст)
    mobile_snow: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    # 📅 ҷадвали худкор: танҳо вақте ки schedule_enabled=1 санаҳо кор мекунанд
    schedule_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # 📅 санаҳои худкори фурӯзон/хомӯш (холӣ = ҳамеша, то он даме ки enabled=1)
    auto_start: Mapped[date | None] = mapped_column(Date, nullable=True)
    auto_end: Mapped[date | None] = mapped_column(Date, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime)
    updated_by: Mapped[int | None] = mapped_column(Integer)


# =====================================================================
# DUEL 1v1 (last import: duel_models needs User from this module)
# =====================================================================
from app.models import duel_models as _duel_models  # noqa: E402,F401

Duel = _duel_models.Duel
DuelKick = _duel_models.DuelKick
DuelStateSnapshot = _duel_models.DuelStateSnapshot
