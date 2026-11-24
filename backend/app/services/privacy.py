"""🧼 Пинҳон кардан ва ҷамъ кардани маълумоти манбаи корбар.

Қоида: IP-и хом ҳеҷ гоҳ ба датабес наменависем — танҳо шакли
пинҳоншуда (`37.27.245.xxx`). UA-и хом низ нигоҳ дошта намешавад:
дар вазифаи заминави́ танҳо навъи дастгоҳ ваbrowser истихроҷ мешавад.
"""
from __future__ import annotations

import ipaddress
import re
from typing import Any

from fastapi import Request

from app.config import settings


def normalize_phone(phone: str | None) -> str:
    """Ягона шакли телефон барои калидҳои Redis.

    Ҳамаи ин шаклҳо ба як калид меафтанд:
        +992 90 123-45-67  ·  901234567  ·  09901234567  ·  992901234567
    """
    digits = re.sub(r"\D", "", phone or "")
    if not digits:
        return "unknown"
    if digits.startswith("992"):
        return digits[:12]
    # 0/00-ро аз аввал мепартоем (формати дохилӣ)
    stripped = digits.lstrip("0")
    if stripped.startswith("992"):
        return stripped[:12]
    if len(stripped) > 9:
        stripped = stripped[-9:]
    return "992" + stripped


def _trusted_proxies() -> list[ipaddress._BaseNetwork]:
    raw = settings.TRUSTED_PROXIES.strip()
    values = [v.strip() for v in raw.split(",") if v.strip()] if raw else [
        "127.0.0.0/8", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
    ]
    nets: list[ipaddress._BaseNetwork] = []
    for value in values:
        try:
            nets.append(ipaddress.ip_network(value, strict=False))
        except ValueError:
            continue
    return nets


def mask_phone(phone: str | None) -> str:
    """Телефон барои лог: охирин 4 рақам монда, қолбахон пинҳон."""
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) <= 4:
        return "***" + digits
    return "*" * (len(digits) - 4) + digits[-4:]


def mask_ip(ip: str | None) -> str:
    """IP барои UI/лог: IPv4 → `a.b.c.xxx`, IPv6 → `abcd:xxxx::masked`."""
    raw = (ip or "").strip()
    if not raw:
        return "—"
    try:
        addr = ipaddress.ip_address(raw)
    except ValueError:
        return re.sub(r"\d+$", "xxx", raw)[:64]
    if isinstance(addr, ipaddress.IPv4Address):
        parts = str(addr).split(".")
        return f"{parts[0]}.{parts[1]}.{parts[2]}.xxx"
    return f"{str(addr).split(':')[0] or '::'}:xxxx::masked"


def client_ip(request: Request | None) -> str:
    """IP-и воқеӣ — танҳо аз прокси-и боэътимод X-Forwarded-For хонда мешавад.

    nginx `X-Forwarded-For: $proxy_add_x_forwarded_for` мефиристад →
    охирин адад IP-и воқеии мизоҷ. Дар акси ҳол `request.client.host`
    истифода мешавад (то сари XFF-и қалбакӣ лимитро давр назанад).
    """
    if request is None:
        return "unknown"
    peer = request.client.host if request.client and request.client.host else ""
    trusted = False
    if peer:
        try:
            addr = ipaddress.ip_address(peer)
            trusted = any(addr in net for net in _trusted_proxies())
        except ValueError:
            trusted = False
    if trusted:
        xff = request.headers.get("x-forwarded-for")
        if xff:
            parts = [p.strip() for p in xff.split(",") if p.strip()]
            if parts:
                return parts[-1]
        real_ip = (request.headers.get("x-real-ip") or "").strip()
        if real_ip:
            return real_ip
    return peer or "unknown"


def collect_request_meta(request: Request | None) -> dict[str, Any]:
    """Маълумоти ҳадди ақал барои вазифаи заминави́.

    IP-и хом ва user-agent танҳо дар хотира (дар дохили вазифа) мавҷуданд;
    ба датабес танҳо натиҷаи коркард (кишвар, шаҳр, дастгоҳ,browser,
    IP-и пинҳоншуда) навишта мешавад.
    """
    if request is None:
        return {"ip": "", "ip_masked": "—", "user_agent": "", "referrer": "", "utm_source": ""}
    q = request.query_params
    utm = (
        q.get("utm_source")
        or q.get("source")
        or q.get("ref_source")
        or ""
    ).strip()[:64]
    return {
        "ip": client_ip(request),
        "ip_masked": mask_ip(client_ip(request)),
        "user_agent": (request.headers.get("user-agent") or "")[:512],
        "referrer": (request.headers.get("referer") or "")[:512],
        "utm_source": utm,
        "country_hint": (
            request.headers.get("x-country-code")
            or request.headers.get("cf-ipcountry")
            or ""
        ).strip()[:8].upper(),
    }


def detect_channel(meta: dict[str, Any], referral_code: str | None = None) -> str:
    """Канали омадан: invite / telegram / instagram / direct / other."""
    if referral_code:
        return "invite"
    haystack = " ".join(
        str(meta.get(k) or "").lower()
        for k in ("utm_source", "referrer")
    )
    if "telegram" in haystack or "t.me" in haystack or " tg" in haystack:
        return "telegram"
    if "instagram" in haystack or "ig" in haystack or "insta" in haystack:
        return "instagram"
    if "google" in haystack or "yandex" in haystack or "facebook" in haystack:
        return "other"
    if not haystack.strip():
        return "direct"
    return "other"


_CHANNEL_LABELS = {
    "invite": "аз дӯст",
    "telegram": "Telegram",
    "instagram": "Instagram",
    "direct": "мустақим",
    "other": "дигар",
}


def channel_label(channel: str | None) -> str:
    return _CHANNEL_LABELS.get(channel or "", "—")
