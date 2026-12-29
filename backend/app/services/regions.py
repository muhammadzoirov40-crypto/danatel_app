# -*- coding: utf-8 -*-
"""🌍 Минтақаҳои хомӯш/фаъол (талаби соҳиб 20.11.2026).

Танзимот дар `regions_enabled.json` дар папкаи backend нигоҳ дошта мешавад
(ба git намеравад — маълумоти корӣ). Минтақаҳо аз каталоги воқеии FireLoot
меоянд (`lookup.regions_for_slug`), мо танҳо рӯйхати хомӯшшудаҳоро нигоҳ
медорем ва ҳангоми додани `game.regions` онҳоро мегирем.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path

_FILE = Path(__file__).resolve().parents[2] / "regions_enabled.json"
_LOCK = threading.Lock()


def _read() -> dict[str, list[str]]:
    try:
        data = json.loads(_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def disabled(game: str) -> set[str]:
    """Минтақаҳои хомӯшшудаи як бозӣ."""
    rows = _read().get("regions", {}).get(game, [])
    return {str(x) for x in rows} if isinstance(rows, list) else set()


def set_enabled(game: str, region: str, enabled: bool) -> None:
    """Фаъол/хомӯш кардани як минтақа (дар калиди `regions`)."""
    region = str(region).strip().upper()
    if not region:
        return
    with _LOCK:
        data = _read()
        rows = set(str(x) for x in data.get("regions", {}).get(game, [])) if isinstance(data.get("regions", {}).get(game), list) else set()
        if enabled:
            rows.discard(region)
        else:
            rows.add(region)
        data.setdefault("regions", {})[game] = sorted(rows)
        _FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def custom(game: str) -> list[str]:
    """Минтақаҳои иловагии админро бармегардонад.

    Манбаъҳои провайдерӣ тағйир дода намешаванд: ин рӯйхат танҳо барои
    минтақаҳои дастӣ илова‌شуда аст ва дар ҳамон файли бозгаштпазир нигоҳдорӣ
    мешавад.
    """
    rows = _read().get("custom_regions", {}).get(game, [])
    return sorted({str(x).strip().upper() for x in rows if str(x).strip()}) if isinstance(rows, list) else []


def add_custom(game: str, region: str) -> str:
    region = str(region).strip().upper()
    if not region:
        raise ValueError("region is required")
    with _LOCK:
        data = _read()
        groups = data.setdefault("custom_regions", {})
        rows = {str(x).strip().upper() for x in groups.get(game, []) if str(x).strip()} if isinstance(groups.get(game), list) else set()
        rows.add(region)
        groups[game] = sorted(rows)
        _FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return region


def rename_custom(game: str, old_region: str, new_region: str) -> str:
    old = str(old_region).strip().upper()
    new = str(new_region).strip().upper()
    if not old or not new:
        raise ValueError("both regions are required")
    with _LOCK:
        data = _read()
        groups = data.setdefault("custom_regions", {})
        rows = {str(x).strip().upper() for x in groups.get(game, []) if str(x).strip()} if isinstance(groups.get(game), list) else set()
        if old not in rows:
            raise KeyError(old)
        rows.discard(old)
        rows.add(new)
        groups[game] = sorted(rows)
        disabled_rows = set(str(x).strip().upper() for x in data.get("regions", {}).get(game, []) if str(x).strip())
        if old in disabled_rows:
            disabled_rows.discard(old)
            disabled_rows.add(new)
            data.setdefault("regions", {})[game] = sorted(disabled_rows)
        _FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return new


# =====================================================================
# 📦 ГУРӮҲҲОИ МАҲСУЛОТ (алмос / пропуск / ваучер …) — соҳиб 21.11.2026
# =====================================================================
GROUPS = ("likes", "diamonds", "currency", "vouchers", "passes", "packs")


def disabled_groups(game: str) -> set[str]:
    data = _read().get("groups", {})
    rows = data.get(game, []) if isinstance(data, dict) else []
    return {str(x) for x in rows} if isinstance(rows, list) else set()


def set_group_enabled(game: str, group: str, enabled: bool) -> None:
    if group not in GROUPS:
        return
    with _LOCK:
        data = _read()
        rows = set(str(x) for x in data.get("groups", {}).get(game, [])) if isinstance(data.get("groups", {}).get(game), list) else set()
        if enabled:
            rows.discard(group)
        else:
            rows.add(group)
        data.setdefault("groups", {})[game] = sorted(rows)
        _FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def disabled_products(game: str) -> set[int]:
    data = _read().get("products", {})
    rows = data.get(game, []) if isinstance(data, dict) else []
    return {int(x) for x in rows if str(x).isdigit()} if isinstance(rows, list) else set()


def set_product_enabled(game: str, product_id: int, enabled: bool) -> None:
    with _LOCK:
        data = _read()
        rows = set(int(x) for x in data.get("products", {}).get(game, [])
                   if str(x).isdigit()) if isinstance(data.get("products", {}).get(game), list) else set()
        if enabled:
            rows.discard(int(product_id))
        else:
            rows.add(int(product_id))
        data.setdefault("products", {})[game] = sorted(rows)
        _FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def group_of(p) -> str:
    """Гурӯҳи маҳсулот — ҳамон қоидаи `groupOf`-и OrderForm (frontend)."""
    kind = (getattr(p, "ls_kind", "") or "").strip()
    prov = (getattr(p, "provider", "") or "").strip()
    name = (getattr(p, "name_tj", "") or getattr(p, "name", "") or "").lower()
    sku = (getattr(p, "sku", "") or "").lower()
    if prov == "leakstudio" and kind in ("likes", "auto_likes"):
        return "likes"
    if "лайк" in name or "likes" in name:
        return "likes"
    if sku.startswith("voucher") or "voucher" in name or "ваучер" in name:
        return "vouchers"
    # ✅ Номи махсус → бахш, БЕИЧОИ amount (соҳиб 05.12.2026: «diamond алоҳида,
    #    cash алоҳида»). acecraft ҳамааш amount=0 буд → ҳамааш TO'PLAMLAR мешуд.
    if "diamond" in name or "алмос" in name or "алмаз" in name or "💎" in name:
        return "diamonds"
    if "cash" in name or "м-каш" in name or "мкаш" in name or "💵" in name:
        return "currency"
    amount = int(getattr(p, "amount", 0) or 0)
    if amount > 0:
        return "currency"
    if "pass" in name or "level" in name or "пропуск" in name:
        return "passes"
    return "packs"
