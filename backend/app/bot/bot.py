"""Telegram Bot барои донати бозиҳо (aiogram 3)."""
from __future__ import annotations

import asyncio
import logging
import os
import tempfile
from typing import Any

from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import Command, CommandStart
from aiogram.types import (CallbackQuery,Message,InlineKeyboardButton,InlineKeyboardMarkup,)
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.config import settings
from app.database import SessionLocal
from app.models import AuditLog, Game, Order, OrderStatus, Product
from app.services import dc_push, dc_service, telegram_service
from app.services.daily_bonus import safe_grant_daily_bonus
from app.services.game_aliases import product_visible
from app.services.provider_state import provider_is_enabled

logger = logging.getLogger("bot")

bot = Bot(
    token=settings.TELEGRAM_BOT_TOKEN,
    default=DefaultBotProperties(parse_mode=ParseMode.HTML),
)
dp = Dispatcher()
router = Router()
dp.include_router(router)

LANGS: dict[str, str] = {}  # chat_id -> lang

# =====================================================================
# 📝 МАТНҲО БА 4 ЗАБОН
# =====================================================================
T = {
    "welcome": {
        "tj": "👋 Хуш омадед!",
        "ru": "👋 Добро пожаловать!",
        "en": "👋 Welcome!",
        "uz": "👋 Xush kelibsiz!",
    },
    # 🚀 Саҳифаи оғоз барои клиент: ду роҳ — боти Telegram ё веб-сайт
    "start_card": {
        "tj": (
            "👋 <b>Хуш омадед ба donatshop!</b>\n"
            "🔥 Донат ва бозиҳо дар як ҷо\n\n"
            "👇 Интихоб кунед — бот ё веб-сайт:"
        ),
        "ru": (
            "👋 <b>Добро пожаловать в donatshop!</b>\n"
            "🔥 Донат и игры в одном месте\n\n"
            "👇 Выбирайте — бот или сайт:"
        ),
        "en": (
            "👋 <b>Welcome to donatshop!</b>\n"
            "🔥 Donations & games in one place\n\n"
            "👇 Choose — bot or website:"
        ),
        "uz": (
            "👋 <b>donatshop'ga xush kelibsiz!</b>\n"
            "🔥 Donat va o'yinlar bir joyda\n\n"
            "👇 Tanlang — bot yoki sayt:"
        ),
    },
    "enter_id": {
        "tj": "📱 <b>{label}</b> -ро нависед:",
        "ru": "📱 Введите <b>{label}</b>:",
        "en": "📱 Enter your <b>{label}</b>:",
        "uz": "📱 <b>{label}</b> kiriting:",
    },
    "choose_amount": {
        "tj": "💎 Маҳсулотро интихоб кунед:",
        "ru": "💎 Выберите количество:",
        "en": "💎 Choose an amount:",
        "uz": "💎 Miqdorni tanlang:",
    },
    "bad_id": {
        "tj": "❌ ID нодуруст аст. Дубора нависед:",
        "ru": "❌ ID неверный. Попробуйте ещё раз:",
        "en": "❌ Invalid ID. Try again:",
        "uz": "❌ ID noto'g'ri. Qaytadan kiriting:",
    },
    "order_created": {
        "tj": "✅ Фармоиш <b>#{id}</b> сохта шуд!\n💰 {amount} сомонӣ\n\n⏳ Пардохтро дар DC Wallet тасдиқ кунед:",
        "ru": "✅ Заказ <b>#{id}</b> создан!\n💰 {amount} сомони\n\n⏳ Подтвердите оплату в DC Wallet:",
        "en": "✅ Order <b>#{id}</b> created!\n💰 {amount} TJS\n\n⏳ Confirm payment in DC Wallet:",
        "uz": "✅ Buyurtma <b>#{id}</b> yaratildi!\n💰 {amount} somoni\n\n⏳ DC Wallet'da to'lovni tasdiqlang:",
    },
    "back": {"tj": "⬅️ Оянда", "ru": "⬅️ Назад", "en": "⬅️ Back", "uz": "⬅️ Orqaga"},
    "cancel": {"tj": "🚫 Бекор кардан", "ru": "🚫 Отмена", "en": "🚫 Cancel", "uz": "🚫 Bekor qilish"},
    "no_games": {
        "tj": "Ҳоло бозӣ мавҷуд нест.",
        "ru": "Пока нет игр.",
        "en": "No games yet.",
        "uz": "Hozircha o'yinlar yo'q.",
    },
}


def t(key: str, lang: str = "tj", **kwargs: Any) -> str:
    entry = T.get(key, {})
    text = entry.get(lang) or entry.get("tj") or key
    return text.format(**kwargs)


def get_lang(chat_id: int | str) -> str:
    return LANGS.get(str(chat_id), "tj")


# =====================================================================
# 🧩 КЛАВИАТУРАҲО
# =====================================================================
def games_keyboard(lang: str) -> InlineKeyboardMarkup:
    with SessionLocal() as db:
        games = db.scalars(
            select(Game)
            .options(selectinload(Game.products))
            .where(Game.is_active.is_(True))
            .order_by(Game.sort_order, Game.id)
        ).all()

        # Менюи бот ҳам бояд аз каталоги веб пайравӣ кунад: бозие, ки ҳамаи
        # маҳсулоташ аз API-и хомӯшанд, ба муштарӣ нишон дода намешавад.
        games = [
            game
            for game in games
            if any(
                product.is_active
                and product_visible(game.slug, product.provider)
                and provider_is_enabled(db, product.provider)
                for product in game.products
            )
        ]

    if not games:
        return InlineKeyboardMarkup(inline_keyboard=[])

    rows: list[list[InlineKeyboardButton]] = []
    row: list[InlineKeyboardButton] = []
    for g in games:
        row.append(
            InlineKeyboardButton(
                text=f"{g.emoji} {g.get_name(lang)}",
                callback_data=f"game:{g.slug}",
            )
        )
        if len(row) == 2:
            rows.append(row)
            row = []
    if row:
        rows.append(row)

    # Забон
    rows.append(
        [
            InlineKeyboardButton(text="🇹🇯 TJ", callback_data="lang:tj"),
            InlineKeyboardButton(text="🇷🇺 RU", callback_data="lang:ru"),
            InlineKeyboardButton(text="🇺🇸 EN", callback_data="lang:en"),
            InlineKeyboardButton(text="🇺🇿 UZ", callback_data="lang:uz"),
        ]
    )
    return InlineKeyboardMarkup(inline_keyboard=rows)


def products_keyboard(slug: str, lang: str) -> InlineKeyboardMarkup:
    with SessionLocal() as db:
        products = db.scalars(
            select(Product)
            .join(Game)
            .where(Game.slug == slug, Product.is_active.is_(True))
            .order_by(Product.sort_order, Product.id)
        ).all()
        products = [
            product
            for product in products
            if product_visible(slug, product.provider)
            and provider_is_enabled(db, product.provider)
        ]

    rows = [
        [
            InlineKeyboardButton(
                text=f"{p.get_name(lang)} — {float(p.price_tjs):.2f} сомонӣ",
                callback_data=f"prod:{slug}:{p.id}",
            )
        ]
        for p in products
    ]
    rows.append([InlineKeyboardButton(text=t("back", lang), callback_data="home")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def pay_keyboard(order_id: int, url: str, lang: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="💳 Пардохт / Оплата / Pay", url=url or "https://t.me")],
            [InlineKeyboardButton(text=t("cancel", lang), callback_data="home")],
        ]
    )


def start_links_kb() -> InlineKeyboardMarkup:
    """🚀 Ду силкаи оғоз барои клиент: 1) боти Telegram  2) веб-сайт."""
    site = (settings.FRONTEND_URL or "").rstrip("/")
    rows = [
        [InlineKeyboardButton(text="🤖 Telegram бот", url="https://t.me/ONLAYN_ALMAZ_TJ_bot")],
    ]
    if site.startswith("http"):
        rows.append([InlineKeyboardButton(text="🌐 Веб-сайт", url=site)])
    return InlineKeyboardMarkup(inline_keyboard=rows)


# Ҳолати сӯҳбат: chat_id -> {game, player_id}
SLOTS: dict[str, dict] = {}


# =====================================================================
# 🤖 ҲАНДЛЕРҲО
# =====================================================================
@router.message(CommandStart())
async def cmd_start(message: Message):
    lang = get_lang(message.chat.id)
    with SessionLocal() as db:
        from app.models import User

        user = db.scalar(select(User).where(User.telegram_id == str(message.chat.id)))
        if user is None:
            user = User(
                telegram_id=str(message.chat.id),
                username=message.from_user.username if message.from_user else None,
                full_name=message.from_user.full_name if message.from_user else None,
                language=lang,
            )
            db.add(user)
            db.commit()

    await message.answer(t("start_card", lang), reply_markup=start_links_kb())


@router.callback_query(F.data.startswith("lang:"))
async def cb_lang(call: CallbackQuery):
    lang = (call.data or "").split(":")[1]
    LANGS[str(call.message.chat.id)] = lang
    await call.answer("✅")
    await call.message.edit_text(t("start_card", lang), reply_markup=start_links_kb())


@router.callback_query(F.data == "home")
async def cb_home(call: CallbackQuery):
    lang = get_lang(call.message.chat.id)
    await call.answer()
    await call.message.edit_text(t("start_card", lang), reply_markup=start_links_kb())


@router.callback_query(F.data.startswith("game:"))
async def cb_game(call: CallbackQuery):
    slug = (call.data or "").split(":", 1)[1]
    lang = get_lang(call.message.chat.id)
    with SessionLocal() as db:
        game = db.scalar(select(Game).where(Game.slug == slug))
        if game is None:
            await call.answer("Не найдено", show_alert=True)
            return
        products = db.scalars(
            select(Product)
            .where(Product.game_id == game.id, Product.is_active.is_(True))
        ).all()
        if not any(
            product_visible(slug, product.provider)
            and provider_is_enabled(db, product.provider)
            for product in products
        ):
            await call.answer("Ин бозӣ ҳоло дастрас нест", show_alert=True)
            return
        label = game.get_player_label(lang)

    # Сабти слот (бозӣ + ID)
    SLOTS[str(call.message.chat.id)] = {"game": slug}

    await call.answer()
    await call.message.edit_text(
        t("enter_id", lang, label=label),
        reply_markup=InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text=t("back", lang), callback_data="home")]]
        ),
    )


@router.message(F.text)
async def on_text(message: Message):
    lang = get_lang(message.chat.id)

    # 🔔 Пуши DC (талаби соҳиб, 05.11.2026): танҳо чати админ —
    #    огоҳиномаи DC-ро ба бот ФОРВАРД ё нусхабардорӣ кунед →
    #    ҳамон `process_push`, ки вебхук истифода мебарад → ҷавоб бо
    #    натиҷа (✅ қабул / ♻️ такрорӣ / ⚠️ бе маблағ / ❌ бе дархост).
    #    Одамони дигар ҳамон роҳи пешинаро мегиранд (мизичаи оғоз).
    text = (message.text or "").strip()
    if _admin_chat(message.chat.id) and text and not text.startswith("/"):
        forwarded = getattr(message, "forward_origin", None) is not None
        if forwarded or dc_push.looks_like_push(text):
            with SessionLocal() as db:
                result = dc_push.process_push(db, body=text)
            await message.answer(dc_push.format_reply(result, lang))
            return

    slot = SLOTS.get(str(message.chat.id), {})

    # Агар ID талаб карда шудааст
    if "game" in slot and "player_id" not in slot:
        player_id = (message.text or "").strip()
        # ✅ Бозиҳои бо МАТНӢ (GrowID / Minecraft Username / Roblox / @username):
        #    рақам лозим НЕСТ — ҳарф кофист (04.12.2026)
        from app.routers.lookup import TEXT_ID_GAMES

        needs_text = str(slot.get("game") or "") in TEXT_ID_GAMES
        if len(player_id) < 2 or (
            not needs_text and not player_id.replace("-", "").isdigit()
        ):
            await message.answer(t("bad_id", lang))
            return
        slot["player_id"] = player_id
        SLOTS[str(message.chat.id)] = slot
        await message.answer(
            t("choose_amount", lang),
            reply_markup=products_keyboard(slot["game"], lang),
        )
        return

    await message.answer(t("start_card", lang), reply_markup=start_links_kb())


@router.callback_query(F.data.startswith("prod:"))
async def cb_product(call: CallbackQuery):
    _, slug, pid = (call.data or "").split(":")
    lang = get_lang(call.message.chat.id)
    slot = SLOTS.get(str(call.message.chat.id), {})
    player_id = slot.get("player_id", "unknown")

    with SessionLocal() as db:
        game = db.scalar(select(Game).where(Game.slug == slug))
        product = db.get(Product, int(pid))
        if game is None or product is None:
            await call.answer("Хатогӣ", show_alert=True)
            return
        if not provider_is_enabled(db, product.provider):
            await call.answer("Ин маҳсулот ҳоло дастрас нест", show_alert=True)
            return

        order = Order(
            game_id=game.id,
            product_id=product.id,
            player_id=player_id,
            amount_tjs=float(product.price_tjs),
            language=lang,
            status=OrderStatus.PENDING,
            payment_method="dc_wallet",
            telegram_chat_id=str(call.message.chat.id),
        )
        db.add(order)
        db.commit()
        db.refresh(order)

        order_id = order.id
        amount = float(product.price_tjs)

    # Оғози пардохт
    inv = await dc_service.create_invoice(
        order_id=order_id,
        amount_tjs=amount,
        description=f"{slug} - {product.get_name('tj')}",
        lang=lang,
    )

    with SessionLocal() as db:
        order = db.get(Order, order_id)
        if order is not None:
            order.dc_invoice_id = inv.get("invoice_id")
            order.dc_payment_url = inv.get("payment_url")
            db.commit()

    await call.answer()
    await call.message.edit_text(
        t("order_created", lang, id=order_id, amount=f"{amount:.2f}"),
        reply_markup=pay_keyboard(order_id, inv.get("payment_url", ""), lang),
    )
    SLOTS.pop(str(call.message.chat.id), None)


# ====================== 💳 ДАРХОСТҲОИ ПУР КАРДАН (админ) ======================


def _admin_chat(chat_id: int | str) -> bool:
    """Танҳо чати админ (TELEGRAM_ADMIN_CHAT_ID)."""
    return bool(settings.TELEGRAM_ADMIN_CHAT_ID) and str(chat_id) == str(
        settings.TELEGRAM_ADMIN_CHAT_ID
    )


@router.callback_query(F.data.startswith("topup:"))
async def cb_topup(call: CallbackQuery):
    """✅ Қабул / ❌ Рад / 🔄 Возвратка — танҳо барои админ.

    Баъди қабул тугмаи «🔄 Боз гирифт» мемонад → возвратка аз ҳамон паём.
    """
    if call.message is None or not _admin_chat(call.message.chat.id):
        await call.answer("⛔ Ин амал танҳо барои админ аст", show_alert=True)
        return

    parts = (call.data or "").split(":")
    if len(parts) != 3:
        await call.answer()
        return
    _, action, raw_id = parts
    try:
        request_id = int(raw_id)
    except ValueError:
        await call.answer()
        return

    from app.services import topups as topup_service

    db = SessionLocal()
    markup: InlineKeyboardMarkup | None = None
    try:
        admin_id = topup_service.admin_id_for_chat(db, call.message.chat.id)
        if action == "ok":
            req, _user = topup_service.approve_topup(
                db, request_id, admin_user_id=admin_id, via="telegram"
            )
            result = f"✅ Қабул шуд — баланс +{req.amount_tjs} сомонӣ"
            # 🔄 Возвратка ҳам аз ҳамон паём дастрас мемонад
            markup = InlineKeyboardMarkup(
                inline_keyboard=[
                    [
                        InlineKeyboardButton(
                            text="🔄 Боз гирифт",
                            callback_data=f"topup:revert:{request_id}",
                        )
                    ]
                ]
            )
        elif action == "revert":
            req, _user = topup_service.revert_topup(
                db, request_id, admin_user_id=admin_id, via="telegram"
            )
            result = f"↩️ Боз гирифта шуд — баланс −{req.amount_tjs} сомонӣ"
        else:
            req = topup_service.reject_topup(
                db, request_id, admin_user_id=admin_id, via="telegram"
            )
            result = "❌ Рад шуд"
    except Exception as exc:  # noqa: BLE001 — ҷавоб ба админ
        logger.warning("Дархости #%s ҳал нашуд: %s", raw_id, exc)
        await call.answer(str(exc), show_alert=True)
        return
    finally:
        db.close()

    # Ҳамон паёмро навсозӣ: +натиҷа; тугмаҳо → вазифаи возвратка
    try:
        if call.message.photo:
            await call.message.edit_caption(
                caption=f"{call.message.caption or ''}\n\n{result}",
                reply_markup=markup,
            )
        else:
            await call.message.edit_text(
                text=f"{call.message.text or ''}\n\n{result}",
                reply_markup=markup,
            )
    except Exception:  # noqa: BLE001 — паём навсозӣ нашуд, муҳим не
        pass
    await call.answer(result)


@router.callback_query(F.data.startswith("order:"))
async def cb_order(call: CallbackQuery):
    """✅ Қабул / ❌ Рад — танҳо барои админ.

    Қабул → фармоиш `paid` (пардохт тасдиқ шуд).
    Рад   → фармоиш `failed`.
    """
    if call.message is None or not _admin_chat(call.message.chat.id):
        await call.answer("⛔ Ин амал танҳо барои админ аст", show_alert=True)
        return

    parts = (call.data or "").split(":")
    if len(parts) != 3:
        await call.answer()
        return
    _, action, raw_id = parts
    try:
        order_id = int(raw_id)
    except ValueError:
        await call.answer()
        return

    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        if order is None:
            await call.answer("Фармоиш ёфт нашуд", show_alert=True)
            return

        # Ҳифоз аз тугмаҳои кӯҳна: чеки нав худкор тасдиқ мешавад →
        # тугмаи [Рад] дар паёми таърихӣ фармоиши пардохтшударо бекор
        # НАКУНАД (статуси дигар → амал манъ)
        if order.status not in (OrderStatus.PENDING, OrderStatus.CHECKING):
            await call.answer(
                "Фармоиш аллакай ҳал шудааст (чек худкор тасдиқ шуд)",
                show_alert=True,
            )
            return

        if action == "ok":
            order.status = OrderStatus.PAID
            result = "✅ Қабул шуд — пардохт тасдиқ шуд"
        else:
            order.status = OrderStatus.FAILED
            result = "❌ Рад шуд"

        db.add(
            AuditLog(
                action="order_status_change",
                entity="order",
                entity_id=str(order.id),
                details=f"status -> {order.status} (telegram)",
            )
        )
        db.commit()

        if order.status == OrderStatus.PAID:
            # 🎁 Бонуси рӯзона ҳангоми тасдиқи дастӣ аз Telegram (идемпотент)
            safe_grant_daily_bonus(order.user_id, db, order_id=order.id)
    except Exception as exc:  # noqa: BLE001 — ҷавоб ба админ
        logger.warning("Фармоиши #%s ҳал нашуд: %s", raw_id, exc)
        await call.answer(str(exc), show_alert=True)
        return
    finally:
        db.close()

    # Ҳамон паёмро навсозӣ: +натиҷа
    try:
        if call.message.photo:
            await call.message.edit_caption(
                caption=f"{call.message.caption or ''}\n\n{result}",
            )
        else:
            await call.message.edit_text(
                text=f"{call.message.text or ''}\n\n{result}",
            )
    except Exception:  # noqa: BLE001 — паём навсозӣ нашуд, муҳим не
        pass
    await call.answer(result)


async def on_startup() -> None:
    """Санҷиши кори бот ҳангоми оғоз."""
    if not settings.TELEGRAM_BOT_TOKEN or settings.TELEGRAM_BOT_TOKEN.startswith("123456"):
        logger.warning("TELEGRAM_BOT_TOKEN танзим нашуда — бот хомӯш мемонад")
        return
    try:
        me = await bot.get_me()
        logger.info("Telegram bot оғоз ёфт: @%s", me.username)
    except Exception as exc:  # noqa: BLE001
        logger.error("Telegram bot хатогӣ: %s", exc)


def _clone_router(src: Router) -> Router:
    """Нусхаи router бо ҲАМАИ handler-ҳо (барои боти дуюм).

    aiogram як router-ро ба ду dispatcher намегузорад (``RuntimeError:
    Router is already attached``), аз ин рӯ барои боти дуюм router-и
    нусхабардоришуда месозем. Ҳамон callback-ҳо → ҳамон логика.
    """
    dst = Router()
    for name, obj in src.__dict__.items():
        handlers = getattr(obj, "handlers", None)
        if not isinstance(handlers, list) or not handlers:
            continue
        target = dst.__dict__.get(name)
        target_handlers = getattr(target, "handlers", None)
        if isinstance(target_handlers, list):
            target_handlers.extend(handlers)
    # Под-routerҳо (ҳоло нест, аммо барои оянда)
    for sub in src.sub_routers:
        dst.include_router(_clone_router(sub))
    return dst


def _build_pairs() -> list[tuple[Bot, Dispatcher]]:
    """Ботҳои фаъол + dispatcher-и ҳамон handler-ҳо."""
    wanted: list[tuple[str, str]] = []
    seen: set[str] = set()
    for name in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_TOKEN_2"):
        tok = (getattr(settings, name, "") or "").strip()
        if not tok or tok.startswith("123456") or tok in seen:
            continue
        seen.add(tok)
        wanted.append((name, tok))

    pairs: list[tuple[Bot, Dispatcher]] = []
    for idx, (name, _tok) in enumerate(wanted):
        if idx == 0:
            # Боти аввал — ҳамон bot/dp-и модулӣ (ҳамаи middleware-ҳо)
            pairs.append((bot, dp))
            continue
        extra = Bot(
            token=_tok,
            default=DefaultBotProperties(parse_mode=ParseMode.HTML),
        )
        dp_extra = Dispatcher()
        dp_extra.include_router(_clone_router(router))
        logger.info("Боти дуюм сохта шуд (%s)", name)
        pairs.append((extra, dp_extra))
    return pairs


async def run_bot() -> None:
    """Оғози бот(ҳо) дар ҳолати polling.

    🔒 Танҳо ЯК worker метавонад polling кунад — вагарна Telegram
    ``TelegramConflictError`` медиҳад (ду кас ``getUpdates`` мегиранд).
    """
    _tok1 = (settings.TELEGRAM_BOT_TOKEN or "").strip()
    _tok2 = (settings.TELEGRAM_BOT_TOKEN_2 or "").strip()
    _ok1 = bool(_tok1) and not _tok1.startswith("123456")
    _ok2 = bool(_tok2) and not _tok2.startswith("123456")
    if not _ok1 and not _ok2:
        logger.warning("Бот хомӯш: TELEGRAM_BOT_TOKEN танзим нашудааст")
        return

    # 🔒 Файли қулф — танҳо як процесс polling мекунад (fcntl = Linux/Unix)
    import fcntl

    lock_path = os.path.join(tempfile.gettempdir(), "danatel_bot_polling.lock")
    lock_fh = open(lock_path, "w")
    try:
        fcntl.flock(lock_fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        logger.info(
            "Бот аллакай дар worker-и дигар polling мекунад — ин worker ботро оғоз накард"
        )
        lock_fh.close()
        return

    pairs = _build_pairs()
    if not pairs:
        logger.warning("Бот хомӯш: ҳеҷ токени дуруст ёфт нашуд")
        lock_fh.close()
        return

    await on_startup()
    logger.info("Бот(ҳо) polling мекунад(анд): %d та", len(pairs))
    try:
        await asyncio.gather(*(d.start_polling(b) for b, d in pairs))
    finally:
        for b, _ in pairs:
            try:
                await b.session.close()
            except Exception:  # noqa: BLE001
                pass
        lock_fh.close()
