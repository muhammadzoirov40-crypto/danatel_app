"""
🔍 Логини Player ID / ник — ҳамон коди боти Telegram.

Манбаъҳо (тартиби мувофиқи бот):
  1) 🔥 FireLoot partner API  — манбаи асосӣ (калид лозим)
     POST /validate {sku, uid} → {valid, player_name, name_checked, region}
  2) epep-api.vercel.app     — фолбэк барои Free Fire
  3) wzapiinfo.vercel.app    — фолбэк барои бозиҳои дигар
"""
from __future__ import annotations

import asyncio
import logging
import time
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Game, Product
from app.schemas import PlayerLookupResponse
from app.services.alu_codes import alu_gamecode
from app.services.delivery import alu_auth_headers
from app.services import toplane
from app.services.game_aliases import alias_for, canonical_slug

logger = logging.getLogger("lookup")

router = APIRouter(prefix="/api/games", tags=["Player Lookup"])

# Таймаутҳои якхела бо бот
_API_TIMEOUT = httpx.Timeout(15.0, connect=5.0)
_VALIDATE_TIMEOUT = httpx.Timeout(20.0, connect=5.0)
_LOOKUP_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/141.0.0.0 Safari/537.36"
)
_APP_UA = "DanatelShop/1.0 (+https://danatel.tj)"

# 📦 SKUҳои эҳтимолӣ барои ҳар бозӣ (аз рӯи префикси бот)
_GAME_SKU_PREFIXES: dict[str, tuple[str, ...]] = {
    "ff": ("diamonds_",),
    "pubg": ("pubg_",),
    "mlbb_ru": ("mlbb_",),
    "mlbb_cis": ("mlbbcis_",),
    "bloodstrike": ("bs_",),
    "arena": ("ab_",),
    "arena_infinite": ("abi_",),
    "hok": ("hok_",),
    "marvel": ("mr_",),
}

# 🔀 Ҳама префикси SKU-и бозӣ аз рӯи slug (MLBB = ду минтақа: mlbb_ + mlbbcis_)
#    FF = 11 минтақаи каталоги FireLoot: CIS бе префикс, боқия бо коди кишвар
SLUG_SKU_PREFIXES: dict[str, tuple[str, ...]] = {
    "free-fire": (
        "diamonds_",  # CIS (пешфарз)
        "bd_", "br_", "eu_", "id_", "latam_",
        "mena_", "pk_", "sg_", "tw_", "vn_",
        # CIS бе префикси кишвар: пропускҳо ва вучерҳо
        "levelpass_", "voucher_",
    ),
    "pubg-mobile": ("pubg_",),
    "mobile-legends": ("mlbb_", "mlbbcis_"),
    "blood-strike": ("bs_",),
    "arena-breakout": ("ab_",),
    "arena-breakout-infinite": ("abi_",),
    "honor-of-kings": ("hok_",),
    "marvel-rivals": ("mr_",),
}

# 🌍 Минтақаи пешфарз — ҳамон чизе, ки бот ҳамеша истифода мебурт
#    (FF → CIS, MLBB → Russia; боқияш дар UI интихоб мешавад)
DEFAULT_REGION: dict[str, str] = {
    "free-fire": "CIS",
    "mobile-legends": "MLBB RUSSIA",
}

# ✅ Категорияи бартарӣ (барои он ки SKU-и дуруст интихоб шавад)
#    Масалан: PUBG → `pubg_uc_60` (cat=uc), на `pubg_first_purchase` (cat=other)
_GAME_CATEGORY: dict[str, tuple[str, ...]] = {
    "ff": ("diamonds",),
    "pubg": ("uc", "wow"),
    "mlbb_ru": ("diamonds",),
    "mlbb_cis": ("diamonds",),
    "bloodstrike": ("gold",),
    "arena": ("bonds",),
    "arena_infinite": ("bonds",),
    "hok": ("tokens", "other"),
    "marvel": ("lattice",),
}

# 🗺️ Бозиҳое, ки Zone/Server ID талаб мекунанд (MLBB)
GAMES_NEED_ZONE = {"mobile-legends"}

# 🎮 ALU (aluu.in) — бозиҳои талабкунандаи serverid/zone (65 та аз каталоги ALU).
#    Саҳифаи бозӣ майдони «Zone ID» нишон медиҳад; дар фармоиш ҳамчун
#    «userid (serverid» мефаромад → дар delivery._split_zone ҷудо мешавад.
ALU_NEED_ZONE: set[str] = {
    "aceracer", "aniimo_login", "arknights_endfield", "azur_lane", "destiny_rising",
    "dna", "dragon_nest_m_classic", "dunk_city_dynasty", "esc", "etheria_restart",
    "genshin_login", "genshin_un", "gstm", "harry_potter_magic_awakened", "heartopia",
    "hsr_login", "identityv", "knivesout", "lds", "lds_login", "lifeafter",
    "lineage2m", "lineagew", "magic_chess_gogo", "magic_chest_gogo", "maplestorym",
    "mcgg_my", "mcgg_ph", "mcgg_ru", "mcgg_tr", "mecha_break", "mho", "mla", "mlbb",
    "mlbb_br", "mlbb_fast", "mlbb_id", "mlbb_india_small", "mlbb_ph", "mlbb_ru",
    "mlbb_sgmy", "mlbb_tr", "mlbb_us", "mlbb_vn", "mongil_star_dive", "nikke",
    "nte", "oncehuman", "pgr", "puzzles_and_survival", "racing_master_sea",
    "ragnarok_idle", "ragnarok_origin", "sab", "scz", "solo_leveling",
    "star_resonance", "swordofjustice", "swordofjustice_eu", "swordofjustice_us",
    "tof", "undawn_global", "wor", "wuwa", "zzz_login",
}
GAMES_NEED_ZONE = GAMES_NEED_ZONE | ALU_NEED_ZONE

# ✅ Бозиҳои бо МАТНӢ (на рақам) — таҳқикути расмӣ 04.12.2026.
#    Инҳо «рақам» нест, бояд ҳарф нависанд → бе ин феҳрост:
#      • frontend `inputMode="numeric"` → клавиатураи рақамӣ, ном навиштан номумкин;
#      • lookup/isdigit → «ID нодуруст (фақат рақам)»;
#      • bot.py isdigit → бот ҳам рад мекунад.
#    Манбаъҳо:
#      growtopia  → SEAGM / Codashop / TOPUPLive: «Enter your GrowID»
#      hypixel    → расмии Hypixel Support: «enter your Minecraft Username»
#      rubolx     → slug худаш «Roblox Via Username»
#      telegram   → Telegram Stars → @username
# Бозиҳои матнӣ (username/GrowID/@username).  Дар каталог slug-и Roblox
# ҳам `roblox` ва ҳам slug-и кӯҳнаи `rubolx` дида мешавад; ҳар ду бояд
# username қабул кунанд, то интерфейс ба корбар «Player ID»-и рақамӣ талаб накунад.
TEXT_ID_GAMES: set[str] = {"growtopia", "hypixel", "roblox", "rubolx", "telegram"}

# Фолбэк агар /products дастрас набошад (ҳамон бот)
FALLBACK_SKUS: dict[str, str] = {
    "ff": "diamonds_110",
    "pubg": "pubg_uc_60",
    "bloodstrike": "bs_gold_100",
    "mlbb_ru": "mlbb_diamonds_50",
    "arena": "ab_bonds_60",
    "arena_infinite": "abi_bonds_100",
    "hok": "hok_honor_point_value_pack",
    "marvel": "mr_lattice_600",
}

# slug → калиди бозӣ
GAME_KEY: dict[str, str] = {
    "free-fire": "ff",
    "pubg-mobile": "pubg",
    "mobile-legends": "mlbb_ru",
    "blood-strike": "bloodstrike",
    "arena-breakout": "arena",
    "arena-breakout-infinite": "arena_infinite",
    "honor-of-kings": "hok",
    "marvel-rivals": "marvel",
}

GAME_LABEL: dict[str, str] = {
    "free-fire": "Free Fire",
    "pubg-mobile": "PUBG Mobile",
    "mobile-legends": "Mobile Legends",
    "blood-strike": "Blood Strike",
    "arena-breakout": "Arena Breakout",
    "arena-breakout-infinite": "Arena Breakout: Infinite",
    "honor-of-kings": "Honor of Kings",
    "marvel-rivals": "Marvel Rivals",
    "roblox": "Roblox",
    "rubolx": "Roblox Via Username",
}

PRODUCTS_TTL = 15 * 60  # ҳамон бот: 10-15 дақиқа, ҳаргиз зиёда аз 1 соат


# =====================================================================
# 🔥 FIRELOOT — манбаи асосӣ (аз коди бот)
# =====================================================================
class _FireLoot:
    """Тунукаи client-и FireLoot partner API."""

    def __init__(self) -> None:
        self.base = (settings.FIRELOOT_API_URL or "").rstrip("/")
        self.key = settings.FIRELOOT_API_KEY or ""
        self._products: list[dict] = []
        self._products_at: float = 0.0

    @property
    def configured(self) -> bool:
        return bool(self.base and self.key)

    def _headers(self) -> dict[str, str]:
        return {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.key}",
            "User-Agent": _APP_UA,
        }

    async def products(self) -> list[dict]:
        """Рӯйхати маҳсулотҳо (кэш 15 дақиқа)."""
        if time.time() - self._products_at < PRODUCTS_TTL and self._products:
            return self._products
        async with httpx.AsyncClient(timeout=_API_TIMEOUT) as client:
            resp = await client.get(f"{self.base}/products", headers=self._headers())
            resp.raise_for_status()
            data = resp.json()
        if isinstance(data, list):
            self._products = data
            self._products_at = time.time()
        return self._products

    async def balance(self) -> dict:
        """💰 Баланси ҳисоби FireLoot — воқеӣ аз API (бе кэш)."""
        async with httpx.AsyncClient(timeout=_API_TIMEOUT) as client:
            resp = await client.get(f"{self.base}/balance", headers=self._headers())
            resp.raise_for_status()
            data = resp.json()
        return data if isinstance(data, dict) else {}

    @staticmethod
    def _price_key(p: object):
        try:
            return float(p)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return 1e18

    def pick_sku(
        self,
        products: list[dict],
        game: str,
        region: str = "",
        prefixes: tuple[str, ...] | None = None,
    ) -> str | None:
        """Интихоби SKU — аввал минтақаи корбар, баъд категория/префикс, баъд фолбэк."""
        usable = [p for p in products if p.get("sku")]
        pre = tuple(prefixes) if prefixes else _GAME_SKU_PREFIXES.get(game, ())

        # 0️⃣ Минтақаи интихобшудаи корбар (агар дар каталоги FireLoot ҳаст)
        want = str(region or "").strip().upper()
        if want:
            by_region = [
                p for p in usable
                if str(p.get("sku", "")).startswith(pre)
                and str(p.get("region") or "").strip().upper() == want
            ]
            if by_region:
                for cat in _GAME_CATEGORY.get(game, ()):
                    cats = [p for p in by_region if p.get("category") == cat]
                    if cats:
                        cats.sort(key=self._price_key)
                        return str(cats[0]["sku"])
                by_region.sort(key=self._price_key)
                return str(by_region[0]["sku"])

        if game == "ff":
            diamonds = [
                p for p in usable
                if p.get("category") == "diamonds"
                and str(p.get("region", "")).upper() == "CIS"
            ]
            if diamonds:
                diamonds.sort(key=lambda p: self._price_key(p.get("price")))
                return str(diamonds[0]["sku"])
            return FALLBACK_SKUS["ff"]

        # 1️⃣ Префикс + категорияи бартарӣ
        for cat in _GAME_CATEGORY.get(game, ()):
            for product in usable:
                sku = str(product.get("sku", ""))
                if sku.startswith(pre) and product.get("category") == cat:
                    return sku
        # 2️⃣ Танҳо префикс
        for product in usable:
            sku = str(product.get("sku", ""))
            if sku.startswith(pre):
                return sku
        # 3️⃣ Фолбэк
        return FALLBACK_SKUS.get(game)

    def candidate_skus(
        self,
        products: list[dict],
        game: str,
        region: str = "",
        prefixes: tuple[str, ...] | None = None,
    ) -> list[str]:
        """SKU барои /validate: аввал минтақаи интихобшуда, баъд фолбэк.

        ⚠️ Агар минтақа интихоб шуда бошад, фолбэк-и минтақаи ДИГАР
        илова намешавад (масалан: MLBB CIS → фолбэк-и Russia нодуруст).
        """
        out: list[str] = []
        picked = self.pick_sku(products, game, region=region, prefixes=prefixes)
        if picked:
            out.append(picked)
        fb = FALLBACK_SKUS.get(game)
        if fb and fb not in out:
            want = str(region or "").strip().upper()
            fb_region = next(
                (
                    str(p.get("region") or "").strip().upper()
                    for p in products
                    if str(p.get("sku") or "") == fb
                ),
                "",
            )
            if not want or not fb_region or fb_region == want:
                out.append(fb)
        return out

    async def validate(self, uid: str, sku: str, zone: str | None = None) -> dict:
        payload: dict = {"sku": sku, "uid": uid}
        if zone:
            payload["zone"] = zone
        async with httpx.AsyncClient(timeout=_VALIDATE_TIMEOUT) as client:
            resp = await client.post(
                f"{self.base}/validate",
                json=payload,
                headers=self._headers(),
            )
            resp.raise_for_status()
            data = resp.json()
        if not isinstance(data, dict):
            raise ValueError("Bad /validate payload")
        return data


_fireloot = _FireLoot()


# =====================================================================
# 🌍 МИНТАҚАҲО (CIS / BRAZIL / MLBB RUSSIA …) — аз каталоги воқеии FireLoot
# =====================================================================
def regions_for(slug: str, products: list[dict]) -> list[str]:
    """Минтақаҳои воқеии бозӣ — тибқи префикси SKU; пешфарз ҳамеша аввал."""
    prefixes = SLUG_SKU_PREFIXES.get(slug, ())
    if not prefixes:
        return []
    regs: list[str] = []
    for p in products:
        if not str(p.get("sku") or "").startswith(prefixes):
            continue
        r = str(p.get("region") or "").strip()
        if r and r not in regs:
            regs.append(r)
    default = DEFAULT_REGION.get(slug)
    if default in regs:
        return [default, *sorted(r for r in regs if r != default)]
    return sorted(regs)


async def regions_for_slug(slug: str) -> list[str]:
    """Минтақаҳо барои саҳифаи бозӣ — ҳамаи хатогиҳо → [] (саҳифа мешинад)."""
    # Минтақаҳои иловагии админӣ бояд ҳатто ҳангоми дастнорас будани
    # таъминкунанда ҳам дар интерфейс намоён бошанд. Онҳо дар JSON-и баръакс
    # нигоҳдорӣ мешаванд ва ба API-и таъминкунанда тағйир намедиҳанд.
    from app.services.regions import custom as _custom_regions, disabled as _disabled_regions
    custom_regions = _custom_regions(slug)
    if not _fireloot.configured:
        return [r for r in custom_regions if r not in _disabled_regions(slug)]
    try:
        products = await _fireloot.products()
    except Exception as exc:  # noqa: BLE001
        logger.warning("FireLoot /products (минтақа) ноком: %s", exc)
        return [r for r in custom_regions if r not in _disabled_regions(slug)]
    # 🌍 Минтақаҳои хомӯшшударо аз танзимоти админ мегирем (соҳиб 20.11.2026)
    available = list(dict.fromkeys([*regions_for(slug, products), *custom_regions]))
    return [r for r in available if r not in _disabled_regions(slug)]


def _split_uid_zone(slug: str, uid: str) -> tuple[str, str | None]:
    """
    Ҷудокунии ID ва Zone (барои MLBB: «12345678 (1234)» ё «12345678 1234»).
    Барои бозиҳои бе zone → танҳо рақамҳо тоза карда мешаванд.
    """
    raw = uid.strip()
    # ✅ Матнӣ (GrowID / Username / @username): ҳарфҳоро ҳаргиз нобуд накунем —
    #    `"PlayerName123"` → танҳо `"123"` мемонд!
    if slug in TEXT_ID_GAMES:
        return raw, None
    if slug not in GAMES_NEED_ZONE:
        digits = "".join(ch for ch in raw if ch.isdigit())
        return digits or raw, None

    cleaned = raw.rstrip(",")
    for sep in ("(", ",", "|", " ", "\t"):
        if sep in cleaned:
            left, _, right = cleaned.partition(sep)
            left = "".join(ch for ch in left if ch.isdigit())
            right = "".join(ch for ch in right if ch.isdigit())
            if left and right and 2 <= len(right) <= 6:
                return left, right
    only_digits = "".join(ch for ch in cleaned if ch.isdigit())
    return only_digits or cleaned, None


async def _lookup_fireloot(slug: str, uid: str, region: str = "") -> PlayerLookupResponse | None:
    """
    🔥 Логини ник тавассути FireLoot.
    Бармегардонад: ёфт → ё ҷавоби равшан → ё None (ба фолбэк гузар).
    """
    label = GAME_LABEL.get(slug, slug)
    if not _fireloot.configured:
        return None

    game_key = GAME_KEY.get(slug, slug)
    uid_only, zone = _split_uid_zone(slug, uid)

    try:
        products = await _fireloot.products()
    except Exception as exc:  # noqa: BLE001
        logger.warning("FireLoot /products ноком: %s", exc)
        products = []

    skus = _fireloot.candidate_skus(
        products, game_key, region=region, prefixes=SLUG_SKU_PREFIXES.get(slug)
    )
    if not skus:
        return None

    for sku in skus:
        try:
            data = await _fireloot.validate(uid_only, sku, zone)
        except Exception as exc:  # noqa: BLE001
            logger.warning("FireLoot /validate sku=%s err=%s", sku, exc)
            continue

        if not data.get("valid"):
            code = str(data.get("code") or "")
            if code == "invalid_uid":
                return PlayerLookupResponse(
                    found=False, uid=uid, game=label, message="ID ёфт нашуд ❌"
                )
            if code == "region_unsupported":
                shown = (region or "CIS").strip()
                return PlayerLookupResponse(
                    found=False, uid=uid, game=label,
                    message=f"ID вуҷуд дорад, вале регион мувофиқ нест ({shown})",
                )
            if code in ("zone_required", "invalid_zone", "zone_missing"):
                return PlayerLookupResponse(
                    found=False, uid=uid, game=label,
                    message="Zone (сервер) лозим аст — онро дар майдони «Зона» нависед",
                )
            # product_not_found / product_unavailable → SKU-и дигар
            continue

        player_name = str(data.get("player_name") or "").strip()
        region = str(data.get("region") or "").strip().upper()
        if data.get("name_checked") and player_name:
            logger.info("FireLoot ok uid=%s sku=%s nick=%s", uid_only, sku, player_name)
            return PlayerLookupResponse(
                found=True, uid=uid, game=label,
                nickname=player_name, region=region,
            )
        # ✅ ID дуруст санҷида шуд, вале ном барнамегардад (маҳдудияти FireLoot)
        logger.info("FireLoot valid_no_name uid=%s sku=%s", uid_only, sku)
        return PlayerLookupResponse(
            found=False, uid=uid, game=label,
            message=f"ID дуруст ✓ ({region or label}) — вале ном санҷида нашуд",
        )

    return None


async def _lookup_toplane(slug: str, uid: str, region: str = "") -> PlayerLookupResponse | None:
    """Санҷиши ID аз Toplane; агар категория дар Toplane набошад, fallback медиҳад."""
    if not toplane.configured():
        return None
    label = GAME_LABEL.get(slug, slug)
    uid_only, zone = _split_uid_zone(slug, uid)
    fields: dict[str, str] = {"player_id": uid_only}
    if zone:
        fields["zone"] = zone
    try:
        category_id = toplane.category_id_for_game(slug)
        data = await toplane.category(category_id)
        category = data.get("category") if isinstance(data.get("category"), dict) else {}
        if not category:
            return None
        check_key = str(category.get("idCheckField") or "").strip()
        if not check_key:
            available = category.get("fields") if isinstance(category.get("fields"), list) else []
            check_key = next(
                (str(item.get("key")) for item in available if isinstance(item, dict) and item.get("key")),
                "player_id",
            )
        value = fields.get("player_id", uid_only)
        result = await toplane.check_id(category_id, {check_key: value, **({"zone": zone} if zone else {})})
    except toplane.ToplaneError as exc:
        if exc.code not in {"not_found", "check_unavailable_now", "rate_limited"}:
            logger.warning("Toplane lookup failed for %s: %s", slug, exc.code)
        return None
    except Exception as exc:  # noqa: BLE001
        logger.warning("Toplane lookup failed for %s: %s", slug, exc)
        return None
    if not result.get("valid"):
        return PlayerLookupResponse(found=False, uid=uid, game=label, message="ID ёфт нашуд ❌")
    return PlayerLookupResponse(
        found=True,
        uid=uid,
        game=label,
        nickname=str(result.get("playerName") or "").strip() or None,
        region=str(result.get("region") or region).strip(),
    )


# =====================================================================
# 💠 ALU Name Check (aluu.in) — бозиҳои provider=aluu (bigo, telegram, ...)
#    GET /api/check/game-check?code=<slug>&characterId=<uid>[&server_code=<zone>]
#    Ҷавоб: {"valid":"valid","name":"<ном>"} | {"valid":"invalid","name":"na"}
#    Ройгон: free plan = 100/рӯз; ҳамон x-api-key; slug = ALU gamecode.
# =====================================================================


# 💠 Cache-и номи ALU — аз сӯхтани quota (100/рӯз ройгон) пешгирӣ мекунад.
_ALU_CACHE: dict[tuple[str, str], tuple[PlayerLookupResponse | None, float]] = {}
_ALU_CACHE_TTL = 86400.0  # 24 соат


def _alu_cached(slug: str, uid: str) -> tuple[bool, PlayerLookupResponse | None]:
    """true = cache ёфт шуд → БЕ quota бармегардад."""
    hit = _ALU_CACHE.get((slug, uid))
    if hit and time.time() - hit[1] < _ALU_CACHE_TTL:
        return True, hit[0]
    return False, None


def _alu_store(slug: str, uid: str, result: PlayerLookupResponse | None) -> None:
    _ALU_CACHE[(slug, uid)] = (result, time.time())
    if len(_ALU_CACHE) > 5000:
        _ALU_CACHE.clear()


def _is_alu_game(db: Session, slug: str) -> bool:
    """Танҳо бозиҳои provider=aluu → ALU quota танҳо барои онҳо сарф шавад."""
    try:
        row = db.execute(
            select(Product.id)
            .join(Game, Game.id == Product.game_id)
            .where(Game.slug == slug, Product.provider == "aluu", Product.is_active)
            .limit(1)
        ).first()
        return row is not None
    except Exception:  # noqa: BLE001
        return True  # хатогӣ → беҳтар ALU кӯшиш кунад


def _is_toplane_game(db: Session, slug: str) -> bool:
    """Агар маҳсулоти фаъол ба Toplane харита шуда бошанд, санҷишро аз Toplane оғоз мекунад."""
    try:
        row = db.execute(
            select(Product.id)
            .join(Game, Game.id == Product.game_id)
            .where(Game.slug == slug, Product.provider == "toplane", Product.is_active)
            .limit(1)
        ).first()
        return row is not None
    except Exception:  # noqa: BLE001
        return False


async def _lookup_alu(
    slug: str, uid: str, region: str = ""
) -> PlayerLookupResponse | None:
    """💠 Номи бозигар аз ALU Name Check. None → ба фолбэк гузар.

    🌐 16.12.2026: `region` барои Free Fire лозим аст —
    `alu_gamecode("free-fire", "CIS")` → `freefire_global`,
    бе минтақа → `freefire_bd` (пешфарз). Ҳарду санҷида шуданд;
    коди минтақа бартарӣ дорад. Калиди cache низ минтақаро дорад.
    """
    if not settings.ALU_API_KEY:
        return None
    uid_only, zone = _split_uid_zone(slug, uid)
    label = GAME_LABEL.get(slug, slug)

    # ✅ Cache: ҳамон (бозӣ, ID, минтақа) дар 24 соат → БЕ quota
    cache_key = f"{slug}|{(region or '').strip().upper()}"
    cached, cached_val = _alu_cached(cache_key, uid)
    if cached:
        return cached_val

    # 💠 ALU кодҳои худашро дорад (`freefire_bd`, `pubgm` …) —
    #    slug-и мо (`free-fire`) бевосита фиристода намешавад → табдил медиҳем.
    alu_code = alu_gamecode(slug, region) or slug
    if slug == "mobile-legends" and zone:
        path = "/api/check/mlbb-check?" + urlencode(
            {"user_id": uid_only, "server_id": zone}
        )
    else:
        params: dict[str, str] = {"code": alu_code, "characterId": uid_only}
        if zone:
            params["server_code"] = zone
        path = "/api/check/game-check?" + urlencode(params)
    url = f"{settings.ALU_API_URL.rstrip('/')}{path}"
    headers = alu_auth_headers("GET", path)
    try:
        async with httpx.AsyncClient(timeout=_VALIDATE_TIMEOUT) as client:
            resp = await client.get(url, headers=headers)
        try:
            data = resp.json()  # ✅ ҳам барои 200 ҳам 403 — хаторо хонем
        except Exception:  # noqa: BLE001
            data = {}
    except Exception as exc:  # noqa: BLE001
        logger.warning("ALU name-check slug=%s uid=%s err=%s", slug, uid_only, exc)
        return None

    # ✅ 05.12.2026: quota пур (HTTP 403 + FREE_DAILY_LIMIT_REACHED) →
    #    ПЕШ аз «ҷустуҷӯ накард» пайваста нишон диҳем ВА cache НАКунем,
    #    то ки пас аз 00:00 IST худкор аз сари нав санҷида шавад.
    code = str(data.get("code") or "")
    msg = str(data.get("message") or "").lower()
    if code == "FREE_DAILY_LIMIT_REACHED" or (
        resp.status_code == 403 and "limit" in msg
    ):
        logger.info("ALU quota exhausted slug=%s uid=%s", slug, uid_only)
        return PlayerLookupResponse(
            found=False, uid=uid, game=label, nickname="",
            message="Лимити рӯзона пур шуд — пас аз нимшаб бисанҷед",
        )

    is_mlbb_check = slug == "mobile-legends" and bool(zone)
    valid = (
        data.get("success") is True
        if is_mlbb_check
        else str(data.get("valid") or "").lower() == "valid"
    )
    if not valid:
        _alu_store(cache_key, uid, None)  # ✅ invalid → cache (баъд накӯшид)
        return None
    name = str(
        (data.get("username") if is_mlbb_check else None)
        or data.get("name")
        or data.get("nickname")
        or ""
    ).strip()
    if not name or name.lower() == "na":
        _alu_store(cache_key, uid, None)
        return None
    logger.info("ALU name-check ok slug=%s uid=%s nick=%s", slug, uid_only, name)
    result = PlayerLookupResponse(found=True, uid=uid, game=label, nickname=name)
    _alu_store(cache_key, uid, result)
    return result


# =====================================================================
# 🌐 ФОЛБЭКҳо (epep / wzapi) — ҳамон бот
# =====================================================================
async def _extract_nickname(data: dict) -> str:
    if not isinstance(data, dict):
        return ""
    for key in ("nickname", "name", "player_name", "playerName",
                "AccountName", "account_name"):
        v = data.get(key)
        if isinstance(v, str) and v.strip():
            return v.strip()
    for nk in ("basicInfo", "basicinfo", "BasicInfo", "data", "player", "account"):
        nested = data.get(nk)
        if isinstance(nested, dict):
            found = await _extract_nickname(nested)
            if found:
                return found
    return ""


async def _extract_region(data: dict) -> str:
    if not isinstance(data, dict):
        return ""
    for key in ("region", "server", "Region", "Server"):
        v = data.get(key)
        if isinstance(v, str) and v.strip():
            return v.strip().upper()
    for nk in ("basicInfo", "basicinfo", "BasicInfo", "data"):
        nested = data.get(nk)
        if isinstance(nested, dict):
            found = await _extract_region(nested)
            if found:
                return found
    return ""


async def _lookup_free_fire(uid: str) -> PlayerLookupResponse:
    """Free Fire аз epep-api + wzapi (мувофиқи бот: 6 регион)."""
    label = GAME_LABEL["free-fire"]
    regions = ("ind", "sg", "br", "us", "id", "ru")

    async with httpx.AsyncClient(
        timeout=_API_TIMEOUT,
        headers={"User-Agent": _LOOKUP_UA, "Accept": "application/json"},
    ) as client:
        for region in regions:
            # --- epep-api ---
            try:
                resp = await client.get(
                    "https://epep-api.vercel.app/api/freefire/player/profile",
                    params={"server": region, "uid": uid,
                            "need_gallery_info": "false", "call_sign_src": "7"},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and data.get("status") != "error":
                        nick = await _extract_nickname(data)
                        if nick:
                            return PlayerLookupResponse(
                                found=True, uid=uid, game=label, nickname=nick,
                                region=await _extract_region(data) or region.upper(),
                            )
            except Exception:  # noqa: BLE001
                pass

            # --- wzapiinfo ---
            try:
                resp = await client.get(
                    "https://wzapiinfo.vercel.app/get",
                    params={"uid": uid, "region": region},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and not data.get("error"):
                        nick = await _extract_nickname(data)
                        if nick:
                            return PlayerLookupResponse(
                                found=True, uid=uid, game=label, nickname=nick,
                                region=await _extract_region(data) or region.upper(),
                            )
            except Exception:  # noqa: BLE001
                pass

    return PlayerLookupResponse(found=False, uid=uid, game=label,
                                message="Ник ёфт нашуд")


async def _lookup_wzapi(uid: str, slug: str) -> PlayerLookupResponse:
    """Фолбэк аз wzapiinfo."""
    label = GAME_LABEL.get(slug, slug)
    async with httpx.AsyncClient(
        timeout=_API_TIMEOUT, headers={"User-Agent": _LOOKUP_UA, "Accept": "application/json"}
    ) as client:
        for url in (
            f"https://wzapiinfo.vercel.app/get?uid={uid}&region=ind",
            f"https://wzapiinfo.vercel.app/get?uid={uid}&region=sg",
        ):
            try:
                resp = await client.get(url)
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and not data.get("error"):
                        nick = await _extract_nickname(data)
                        if nick:
                            return PlayerLookupResponse(
                                found=True, uid=uid, game=label,
                                nickname=nick, region=await _extract_region(data),
                            )
            except Exception:  # noqa: BLE001
                continue
    return PlayerLookupResponse(found=False, uid=uid, game=label,
                                message="Ник ёфт нашуд")


# =====================================================================
# 🎮 ROBLOX — API-и расмии Roblox (ройгон, бе калид, аз сервер кор мекунад)
# =====================================================================
# Сабаби ҷудо кардан (09.12.2026, соҳиб: «барои чӣ номро намеёбад»):
#   rubolx/roblox дар FireLoot нест, ALU ин бозиҳоро надорад, ва фолбэки
#   wzapiinfo барои онҳо 500 медод (лоғ: wzapiinfo.vercel.app/get?uid=...
#   → 500) → ҳамеша «Ник ёфт нашуд».
#   API-и расмии Roblox аз сервер кор мекунад (санҷида шуд: 0.24s, HTTP 200).
#   • rubolx = Username  → POST /v1/usernames/users
#   • roblox  = Player ID → GET  /v1/users/{id}
ROBLOX_SLUGS: set[str] = {"roblox", "rubolx"}
_ROBLOX_API = "https://users.roblox.com/v1"


async def _roblox_call(method: str, url: str, **kwargs: object) -> tuple[int, dict]:
    """Як дархост ба API-и Roblox → (status, json). Барои тест: monkeypatch."""
    async with httpx.AsyncClient(
        timeout=_API_TIMEOUT,
        headers={"User-Agent": _LOOKUP_UA, "Accept": "application/json"},
    ) as client:
        resp = await client.request(method, url, **kwargs)  # type: ignore[arg-type]
        try:
            data = resp.json()
        except Exception:  # noqa: BLE001
            data = {}
        return resp.status_code, data if isinstance(data, dict) else {}


def _roblox_not_found(uid: str, slug: str) -> PlayerLookupResponse:
    return PlayerLookupResponse(
        found=False, uid=uid, game=GAME_LABEL.get(slug, slug),
        message="Ник ёфт нашуд",
    )


def _roblox_error(uid: str, slug: str, status: int) -> PlayerLookupResponse:
    """API дастрас нест/хато дод → фарқ аз «ном вуҷуд надорад»."""
    logger.warning("Roblox API ноком (HTTP %s) uid=%s", status, uid)
    return PlayerLookupResponse(
        found=False, uid=uid, game=GAME_LABEL.get(slug, slug),
        message="Хатогии сервер — дубора кӯшиш кунед",
    )


async def _lookup_roblox(slug: str, uid: str) -> PlayerLookupResponse:
    """Номи корбари Roblox аз API-и расмии Roblox (username ё user id)."""
    label = GAME_LABEL.get(slug, slug)
    try:
        if slug == "rubolx" or not uid.isdigit():
            status, data = await _roblox_call(
                "POST",
                f"{_ROBLOX_API}/usernames/users",
                json={"usernames": [uid], "excludeBannedUsers": False},
            )
            if status != 200:
                return _roblox_error(uid, slug, status)
            rows = data.get("data")
            if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
                return _roblox_not_found(uid, slug)
            row = rows[0]
        else:
            # roblox = рақами User ID (аз `_split_uid_zone` аллакай рақамҳо)
            if not uid.isdigit():
                return _roblox_not_found(uid, slug)
            status, data = await _roblox_call("GET", f"{_ROBLOX_API}/users/{uid}")
            if status == 404:
                return _roblox_not_found(uid, slug)
            if status != 200:
                return _roblox_error(uid, slug, status)
            row = data
        # `name` = номи асосии корбар (ҳамон чизе ки дар бозӣ навишта мешавад)
        nick = str(row.get("name") or row.get("displayName") or "").strip()
    except Exception as exc:  # noqa: BLE001
        logger.warning("Roblox lookup хато uid=%s: %s", uid, exc)
        return _roblox_error(uid, slug, 0)
    if not nick:
        return _roblox_not_found(uid, slug)
    # Roblox минтақаҳо надорад → region = "" (dropdown иваз намешавад)
    return PlayerLookupResponse(found=True, uid=uid, game=label, nickname=nick, region="")


# =====================================================================
# 🌍 МУАЙЯНКУНИИ МИНТАҚАИ ҲАҚИҚӢ — provider-и пуррӣ (мананди FireLoot)
# =====================================================================
# Ҳамон серверҳои бот барои Free Fire.
_DETECT_SERVERS = ("ind", "sg", "br", "us", "id", "ru")
# Таймаути кӯтоҳ: ҳангоми хомӯшӣ тез бармегардад → безарар ба суръат.
_DETECT_TIMEOUT = httpx.Timeout(4.0, connect=2.5)
# ⏱️ Агар сарчашма ноком шуд →60 сония дубора накӯшем (бе таъхири ҳар lookup).
_DETECT_FAIL_COOLDOWN = 60.0
_DETECT_LAST_FAIL = 0.0

# 🗺️ Коди минтақаи Garena (ё сервер) → номи минтақаи FireLoot (dropdown).
#    Агар код номаълум бошад → "" (фаъолсозӣ → ҷавоби FireLoot мемонад).
_FF_REGION_ALIAS: dict[str, str] = {
    "CIS": "CIS", "RU": "CIS", "RUSSIA": "CIS",
    "BD": "BANGLADESH", "BANGLADESH": "BANGLADESH",
    "BR": "BRAZIL", "BRAZIL": "BRAZIL",
    "EU": "EU", "EUROPE": "EU",
    "ID": "INDONESIA", "INDONESIA": "INDONESIA",
    "LATAM": "LATAM", "SAC": "LATAM",
    "ME": "MENA", "MENA": "MENA", "MIDDLEEAST": "MENA",
    "PK": "PAKISTAN", "PAKISTAN": "PAKISTAN",
    "SG": "SG", "SINGAPORE": "SG",
    "TW": "TAIWAN", "TAIWAN": "TAIWAN",
    "VN": "VIETNAM", "VIETNAM": "VIETNAM",
}


def _map_ff_region(raw: str) -> str:
    """Коди муайяншуда → номи минтақаи FireLoot; агар номаълум → ""."""
    if not raw:
        return ""
    key = raw.strip().upper().replace(" ", "")
    if key in _FF_REGION_ALIAS:
        return _FF_REGION_ALIAS[key]
    # агар худи номи пурра (масалан «INDONESIA») омада бошад
    if key in set(_FF_REGION_ALIAS.values()):
        return key
    return ""


async def _probe_region_source(
    client: httpx.AsyncClient, uid: str, server: str
) -> tuple[str, str] | None:
    """Як сервер: epep → wzapi. Бармегардонад (region, nickname) ё None."""
    # --- epep-api (ҳамон бот) ---
    try:
        r = await client.get(
            "https://epep-api.vercel.app/api/freefire/player/profile",
            params={"server": server, "uid": uid,
                    "need_gallery_info": "false", "call_sign_src": "7"},
        )
        if r.status_code == 200:
            data = r.json()
            if isinstance(data, dict) and data.get("status") != "error":
                nick = await _extract_nickname(data)
                if nick:
                    return (await _extract_region(data) or server.upper(), nick)
    except Exception:  # noqa: BLE001
        pass
    # --- wzapiinfo ---
    try:
        r = await client.get(
            "https://wzapiinfo.vercel.app/get",
            params={"uid": uid, "region": server},
        )
        if r.status_code == 200:
            data = r.json()
            if isinstance(data, dict) and not data.get("error"):
                nick = await _extract_nickname(data)
                if nick:
                    return (await _extract_region(data) or server.upper(), nick)
    except Exception:  # noqa: BLE001
        pass
    return None


async def _detect_ff_region(uid: str) -> tuple[str, str]:
    """
    🌍 Минтақаи ҲАҚИҚӢи бозигари Free Fire.

    Ҳамаи серверҳоро parallel санҷида, аввалин ҷое, ки ник ёфт шуд,
    ҳамон минтақаи воқеӣ аст. Бармегардонад: (region, nickname) ё ("", "").
    Ҳангоми хомӯшӣ тез (бо таймаут) бармегардад → безарар.
    """
    global _DETECT_LAST_FAIL
    # ⏱️ Сарчашма ноком аст → то60 сония дубора накӯшем (lookup тез мемонад)
    if time.time() - _DETECT_LAST_FAIL < _DETECT_FAIL_COOLDOWN:
        return ("", "")

    async with httpx.AsyncClient(
        timeout=_DETECT_TIMEOUT,
        headers={"User-Agent": _LOOKUP_UA, "Accept": "application/json"},
    ) as client:
        try:
            results = await asyncio.gather(
                *(_probe_region_source(client, uid, s) for s in _DETECT_SERVERS),
                return_exceptions=True,
            )
        except Exception:  # noqa: BLE001
            _DETECT_LAST_FAIL = time.time()
            return ("", "")
    for res in results:
        if isinstance(res, tuple) and res[0] and res[1]:
            return res  # (region, nickname)
    # Ҳеҷ сарчашма ҷавоб надод → нокомӣ (cooldown)
    _DETECT_LAST_FAIL = time.time()
    return ("", "")


# =====================================================================
# 📡 ЭНДПОИНТ
# =====================================================================
def _drop_echo(resp: PlayerLookupResponse, uid: str, slug: str = "") -> PlayerLookupResponse:
    """🚫 Агар «ном» = худи ID (echo аз манбаъ) → ҳамчун ёфт-нашуд баргардон.
       Масалан blockman_go/imo/hypixel: ном = «1234567890» = худи input."""
    # ✅ 09.12.2026: Roblox АЗ API-и расмӣ меёбад → номи дуруст ҲАМЧУНОН
    #    баробари input аст (username «Magabek389» → name «Magabek389»).
    #    Echo-check инҷо хато мекард: ҳамеша «Ник ёфт нашуд» медод.
    #    (Нодурустии ном: API-и расмӣ барои номи номавҷуд `data: []`
    #     бармегардонад, яъне echo имкон надорад.)
    if slug in ROBLOX_SLUGS:
        return resp
    if resp.found and resp.nickname:
        n = "".join(ch for ch in resp.nickname if not ch.isspace()).lower()
        u = "".join(ch for ch in uid if not ch.isspace()).lower()
        if n and n == u:
            return PlayerLookupResponse(
                found=False, uid=uid, game=resp.game, message="Ник ёфт нашуд",
            )
    return resp


@router.get("/{slug}/lookup", response_model=PlayerLookupResponse)
async def lookup_player(
    slug: str,
    uid: str = Query(..., min_length=3, max_length=64, description="Player ID / UID"),
    region: str = Query("", max_length=64, description="Минтақаи интихобшуда"),
    db: Session = Depends(get_db),
):
    """
    Логини никном ба Player ID.

    Тартибот: FireLoot → 💠ALU Name Check (cache+gate) → epep/wzapi.
    """
    return _drop_echo(await _lookup_impl(slug, uid, region, db), uid, slug)


async def _lookup_impl(
    slug: str, uid: str, region: str = "", db: Session | None = None
) -> PlayerLookupResponse:
    uid = uid.strip()
    alias = alias_for(slug)
    source_slug = canonical_slug(slug)

    # ✅ Валидатсияи асосӣ (ҳамон бот: рақам, мин 8 — ё бо zone барои MLBB)
    uid_only, zone = _split_uid_zone(slug, uid)
    if slug in TEXT_ID_GAMES:
        # ✅ Бозии матнӣ: рақам лозим нест — танҳо дарозии мӯътабар
        if not (3 <= len(uid_only) <= 64):
            return PlayerLookupResponse(
                found=False, uid=uid, game=GAME_LABEL.get(slug, slug),
                message="ID нодуруст (3–64 ҳарф)",
            )
    else:
        digits = "".join(ch for ch in uid_only if ch.isdigit())
        min_len = 7 if slug in GAMES_NEED_ZONE else 8
        if not digits or len(digits) < min_len:
            return PlayerLookupResponse(
                found=False, uid=uid, game=GAME_LABEL.get(slug, slug),
                message=f"ID нодуруст (фақат рақам, мин {min_len} рақам)",
            )

    # 🎮 Roblox: расмии Roblox API — пеш аз FireLoot/ALU (онҳо ин бозиҳоро
    #    надоранд) → суръат 0.24s ва натиҷаи дуруст ба ҷои «ёфт нашуд».
    if slug in ROBLOX_SLUGS:
        return await _lookup_roblox(slug, uid_only)

    # B2B-и Free Fire танҳо аз Toplane санҷиш мекунад; ба FireLoot ё
    # fallback-и дигар нагузаред, то манбаи ду саҳифа омехта нашавад.
    if alias is not None:
        top_result = await _lookup_toplane(source_slug, uid, region)
        if top_result is not None:
            return top_result
        return PlayerLookupResponse(
            found=False,
            uid=uid,
            game=GAME_LABEL.get(source_slug, source_slug),
            message="Санҷиши ID ҳоло дастрас нест",
        )

    if alias is None and db is not None and _is_toplane_game(db, source_slug):
        top_result = await _lookup_toplane(source_slug, uid, region)
        if top_result is not None:
            return top_result

    # 1️⃣ FireLoot (ник + echo-и минтақа) + 🌍 детект минтақаи ҳақиқӣ
    #    Ҳар ду parallel → суръат нопадид намешавад.
    if slug == "free-fire":
        results = await asyncio.gather(
            _lookup_fireloot(slug, uid, region=region),
            _detect_ff_region(uid),
            return_exceptions=True,
        )
        fireloot_result = results[0] if not isinstance(results[0], BaseException) else None
        if isinstance(results[0], BaseException):
            logger.warning("FireLoot lookup хато uid=%s: %s", uid, results[0])
        detected = results[1] if isinstance(results[1], tuple) else ("", "")
        detected_region, detected_nick = detected
        # Коди воқеӣ → номи минтақаи FireLoot; агар номаълум → "" (бе тағйир)
        true_region = _map_ff_region(detected_region)

        if fireloot_result is not None and fireloot_result.found:
            # ✅ Минтақаи ҳақиқӣ бар echo-и FireLoot (dropdown худор иваз мешавад)
            if true_region and true_region != fireloot_result.region:
                return fireloot_result.model_copy(update={"region": true_region})
            return fireloot_result

        if fireloot_result is not None and not fireloot_result.found:
            # FireLoot «ёфт нашуд» (масалан минтақаи нодуруст) →
            # агар дар ҷои дигар ёфт шудааст, ҳамон минтақаи ҳақиқиро бигар
            if true_region and detected_nick:
                return PlayerLookupResponse(
                    found=True, uid=uid, game=GAME_LABEL.get(slug, slug),
                    nickname=detected_nick, region=true_region,
                )
            return fireloot_result

        # FireLoot = None (нодуруст/маҳдудият) → фолбэкҳо + детект
        if true_region and detected_nick:
            return PlayerLookupResponse(
                found=True, uid=uid, game=GAME_LABEL.get(slug, slug),
                nickname=detected_nick, region=true_region,
            )
        # 🌐 16.12.2026 (соҳиб: «ID дуруст аст, вале хатогӣ медиҳад»):
        #    epep-api → 404, api.epep → SSL, wzapiinfo → 500, FireLoot →
        #    timeout → фолбэки кӯҳна ҳамеша «ёфт нашуд» медод.
        #    ALU `freefire_*` бо ҲАМОН ID → `valid:"valid"` + ном
        #    (санҷида шуд: 8848921527 → nickname + region RU).
        #    ⚠️ Ин шоха ПЕШ аз блоки умумии ALU бозмегардад → бояд худам
        #    бихӯрам. Танҳо вақте ки фолбэки кӯҳна ноком шуд → ALU,
        #    то FireLoot ҳангоми барқароршавӣ ҳанӯз манбаи аввал бимонад.
        res = await _lookup_free_fire(uid)
        if res.found:
            return res
        alu_res = await _lookup_alu(slug, uid, region)
        if alu_res is not None and alu_res.found:
            return alu_res
        top_res = await _lookup_toplane(slug, uid, region)
        if top_res is not None:
            return top_res
        return res

    # 1️⃣ FireLoot — манбаи асосӣ (бозиҳои ғайри-FF)
    try:
        result = await _lookup_fireloot(slug, uid, region=region)
    except Exception as exc:  # noqa: BLE001
        logger.warning("FireLoot lookup хато uid=%s: %s", uid, exc)
        result = None
    if result is not None:
        return result

    # 1️⃣.5 💠 ALU Name Check — бозиҳои provider=aluu (FireLoot онҳоро надорад)
    #     мисоли bigo → {"valid":"valid","name":"М Зоиров"}
    #     ✅ GATE: танҳо бозиҳои ALU → quota (100/рӯз) беҳуда насохта шавад.
    if db is None or _is_alu_game(db, slug):
        try:
            alu_result = await _lookup_alu(slug, uid)
        except Exception as exc:  # noqa: BLE001
            logger.warning("ALU lookup хато uid=%s: %s", uid, exc)
            alu_result = None
        if alu_result is not None:
            return alu_result

    # 2️⃣ Фолбэкҳо
    top_result = await _lookup_toplane(slug, uid, region)
    if top_result is not None:
        return top_result
    return await _lookup_wzapi(uid, slug)
