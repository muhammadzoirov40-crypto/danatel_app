"""🔐 Маҳдудсозии вуруд бо Redis (Lua, атомӣ).

Калидҳо:
    login_fail:{endpoint}:{phone}   — шумораи кӯшишҳои ноком (TTL = window)
    login_fail_ip:{endpoint}:{ip}   — ҳамон барои IP
    login_lock:{endpoint}:{phone}   — қулф пас аз LOGIN_MAX_ATTEMPTS (TTL = LOGIN_LOCK_SECONDS)
    login_lock_ip:{endpoint}:{ip}   — қулф барои IP

Ҳама амалҳо (INCR+EXPIRE, SET NX EX, TTL) дар Lua иҷро мешаванд →
чанд worker низ ҳеҷ race надоранд. `REDIS_URL` набошад → fallback дар хотира.

⚠️ Бо `LOGIN_MAX_ATTEMPTS=3`: кӯшиши 1 ва 2 → 401 (бо шумораи боқимонда),
кӯшиши 3 → 429 ва қулф 300 сония. Қулф пеш аз тафтиши парол санҷида мешавад.
"""
from __future__ import annotations

import logging
import math
import threading
import time
from typing import Iterable

from app.config import settings

logger = logging.getLogger("ratelimit_redis")

# INCR + EXPIRE + TTL дар як скрипт. Бармегардонад барои ҳар калид:
#   {allowed (0/1), remaining, retry (TTL)}
_LUA_HIT = """
local out = {}
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
for i = 1, #KEYS do
  local c = redis.call('INCR', KEYS[i])
  if c == 1 then redis.call('EXPIRE', KEYS[i], window) end
  local ttl = redis.call('TTL', KEYS[i])
  if ttl < 0 then redis.call('EXPIRE', KEYS[i], window); ttl = window end
  local allowed = 0
  local left = 0
  local retry = 0
  if c < limit then
    allowed = 1
    left = limit - c
  else
    left = 0
    retry = ttl
  end
  out[i] = { allowed, left, retry }
end
return out
"""

# SET NX EX барои ҳамаи калидҳои қулф — TTL-и воқеӣ баргардонида мешавад
_LUA_LOCK = """
local ttl = tonumber(ARGV[1])
local out = 0
for i = 1, #KEYS do
  redis.call('SET', KEYS[i], '1', 'NX', 'EX', ttl)
  local left = redis.call('TTL', KEYS[i])
  if left > out then out = left end
end
return out
"""

# TTL-и ҳамаи қулфҳо (0 = кушода)
_LUA_LOCK_TTL = """
local out = 0
for i = 1, #KEYS do
  local left = redis.call('TTL', KEYS[i])
  if left > out then out = left end
end
return out
"""

_client: object | None = None
_client_tried = False
_lock = threading.Lock()

# Fallback (бе Redis): key → (count, monotonic expiry); lock → expiry
_LOCAL: dict[str, tuple[int, float]] = {}
_LOCK_LOCAL: dict[str, float] = {}


def _redis():
    global _client, _client_tried
    if _client_tried:
        return _client
    _client_tried = True
    if not settings.REDIS_URL:
        return None
    try:
        import redis  # type: ignore[import-not-found]

        _client = redis.Redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=0.25,
            socket_timeout=0.25,
        )
        _client.ping()  # type: ignore[attr-defined]
        return _client
    except Exception:  # noqa: BLE001
        logger.warning("Redis дастрас нест → ҳисобкунаки маҳаллӣ истифода мешавад")
        _client = None
        return None


def hit(keys: Iterable[str], limit: int, window: int) -> list[tuple[bool, int, int]]:
    """Як кӯшишро сабт мекунад. `allowed=False` → бояд 429 шавад."""
    keys = [k for k in keys if k]
    if not keys:
        return []
    client = _redis()
    if client is not None:
        try:
            raw = client.eval(_LUA_HIT, len(keys), *keys, limit, window)  # type: ignore[attr-defined]
            return [(bool(int(r[0])), int(r[1]), int(r[2])) for r in raw]
        except Exception:  # noqa: BLE001
            logger.warning("Redis Lua ноком → fallback", exc_info=True)

    now = time.monotonic()
    result: list[tuple[bool, int, int]] = []
    with _lock:
        if len(_LOCAL) > 20_000:
            for k in [k for k, (_, exp) in _LOCAL.items() if exp <= now]:
                _LOCAL.pop(k, None)
        for key in keys:
            count, expiry = _LOCAL.get(key, (0, 0.0))
            if expiry <= now:
                count, expiry = 0, now + window
            count += 1
            _LOCAL[key] = (count, expiry)
            retry = max(1, int(expiry - now)) if count >= limit else 0
            result.append((count < limit, max(0, limit - count), retry))
    return result


def lock_ttl(keys: Iterable[str]) -> int:
    """Секундҳои боқимондаи қулф (0 = кушода)."""
    keys = [k for k in keys if k]
    if not keys:
        return 0
    client = _redis()
    if client is not None:
        try:
            return int(client.eval(_LUA_LOCK_TTL, len(keys), *keys))  # type: ignore[attr-defined]
        except Exception:  # noqa: BLE001
            logger.warning("Redis lock TTL ноком → fallback", exc_info=True)
    now = time.monotonic()
    with _lock:
        return max(
            (math.ceil(exp - now) for k in keys if (exp := _LOCK_LOCAL.get(k, 0)) > now),
            default=0,
        )


def set_locks(keys: Iterable[str], ttl: int) -> int:
    """Қулф гузоштан (TTL аз Redis), бармегардонад TTL-и воқеиро."""
    keys = [k for k in keys if k]
    if not keys:
        return 0
    ttl = max(1, int(ttl))
    client = _redis()
    if client is not None:
        try:
            return int(client.eval(_LUA_LOCK, len(keys), *keys, ttl))  # type: ignore[attr-defined]
        except Exception:  # noqa: BLE001
            logger.warning("Redis lock SET ноком → fallback", exc_info=True)
    now = time.monotonic()
    with _lock:
        for key in keys:
            if _LOCK_LOCAL.get(key, 0) <= now:
                _LOCK_LOCAL[key] = now + ttl
        return max(
            (math.ceil(exp - now) for k in keys if (exp := _LOCK_LOCAL.get(k, 0)) > now),
            default=ttl,
        )


def reset(keys: Iterable[str]) -> None:
    """Пас аз вуруди бомуваффақият ҳисобкунак ва қулф пок мешавад."""
    keys = [k for k in keys if k]
    if not keys:
        return
    client = _redis()
    if client is not None:
        try:
            client.delete(*keys)  # type: ignore[attr-defined]
        except Exception:  # noqa: BLE001
            pass
    with _lock:
        for key in keys:
            _LOCAL.pop(key, None)
            _LOCK_LOCAL.pop(key, None)


def clear_all() -> None:
    """Танҳо барои тестҳо."""
    global _client, _client_tried
    with _lock:
        _LOCAL.clear()
        _LOCK_LOCAL.clear()
    _client = None
    _client_tried = False


def keys_for(prefix: str, phone: str, ip: str) -> list[str]:
    return [f"login_fail:{prefix}:{phone}", f"login_fail_ip:{prefix}:{ip}"]


def lock_keys_for(prefix: str, phone: str, ip: str) -> list[str]:
    return [f"login_lock:{prefix}:{phone}", f"login_lock_ip:{prefix}:{ip}"]
