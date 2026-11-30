"""Pure Penalty free-aim logic. No DB/HTTP. secrets.SystemRandom only."""
from __future__ import annotations
from dataclasses import dataclass
import math, secrets
from typing import Literal


class PenaltyError(Exception):
    """Custom exception for penalty-related errors."""


def normalize_speed(value) -> str | None:
    """Normalize speed_level value to "green"|"yellow"|"red"|None.

    Returns None for zone-only requests (speed_level=None).
    Raises PenaltyError for bool (True==1 must not be accepted),
    maps int 0/1/2 and str "0"/"1"/"2" to "green"/"yellow"/"red",
    passes str "green"/"yellow"/"red" through,
    raises PenaltyError for anything else.
    """
    if value is None:
        return None  # zone-only: speed doesn't affect outcome
    if isinstance(value, bool):
        raise PenaltyError("speed_level must be 0, 1, 2, green, yellow or red")
    if isinstance(value, int):
        if value in (0, 1, 2):
            return {0: "green", 1: "yellow", 2: "red"}[value]
        raise PenaltyError("speed_level must be 0, 1, 2, green, yellow or red")
    if isinstance(value, str):
        if value in ("0", "1", "2"):
            return {"0": "green", "1": "yellow", "2": "red"}[value]
        if value in ("green", "yellow", "red"):
            return value
    raise PenaltyError("speed_level must be 0, 1, 2, green, yellow or red")


GOAL_X0 = 0.15
GOAL_X1 = 0.85
GOAL_Y0 = 0.22
GOAL_Y1 = 0.80
POST_W = 0.012

@dataclass(frozen=True)
class SpeedCfg:
    aim_noise: float
    reach_mul: float
    read_sigma: float

GREEN = SpeedCfg(0.010, 0.816, 0.080)
YELLOW = SpeedCfg(0.025, 1.104, 0.110)
RED = SpeedCfg(0.050, 1.369, 0.140)
KEEPER_REACH = 0.150
MISREAD_P = 0.10

@dataclass(frozen=True)
class ShotResult:
    outcome: str
    miss_reason: str | None
    ball_x: float
    ball_y: float
    keeper_x: float
    keeper_y: float
    save_prob: float
    speed: str

_rng = secrets.SystemRandom()
def _clamp(v: float, lo: float, hi: float) -> float: return max(lo, min(hi, v))

def classify_frame(x: float, y: float) -> str | None:
    if x < GOAL_X0 - POST_W or x > GOAL_X1 + POST_W: return "wide"
    if y < GOAL_Y0 - POST_W: return "over"
    if (abs(x - GOAL_X0) <= POST_W or abs(x - GOAL_X1) <= POST_W) and y >= GOAL_Y0 - POST_W: return "post"
    if abs(y - GOAL_Y0) <= POST_W: return "bar"
    return None

def _speed(name: str) -> SpeedCfg:
    if name == "green": return GREEN
    if name == "yellow": return YELLOW
    if name == "red": return RED
    raise ValueError("bad speed")

def resolve_shot(aim_x: float, aim_y: float, speed: str, win: bool) -> ShotResult:
    """Split geometry from cosmetic keeper placement.
    
    - geometry (classify_frame) determines miss/lost outside goal.
    - Keeper placement is cosmetic, depends on the pre-determined win.
    - NO random.random() for win/loss -- that is the single RNG decision in penalty.py:_roll().
    """
    # Step 1: Check if aim point is outside goal using classify_frame on the aim point
    miss_reason = classify_frame(aim_x, aim_y)
    
    # Step 2: If aim outside goal rectangle, post, or bar -> always "miss"
    if miss_reason is not None:
        # Keeper dives near centre, ball stays at aim point
        keeper_x = (aim_x + 0.5) / 2  # near centre x
        keeper_y = (aim_y + 0.5) / 2  # near centre y
        ball_x = aim_x
        ball_y = aim_y
        return ShotResult("miss", miss_reason, ball_x, ball_y, keeper_x, keeper_y, 0.0, speed)

    # Step 3: Aim inside goal — the outcome is the pre-determined `win` (no RNG here).
    cfg = _speed(speed)
    ball_x = _clamp(aim_x + _rng.gauss(0.0, cfg.aim_noise), GOAL_X0 + POST_W, GOAL_X1 - POST_W)
    ball_y = _clamp(aim_y + _rng.gauss(0.0, cfg.aim_noise), GOAL_Y0 + POST_W, GOAL_Y1 - POST_W)

    if win:
        # Goal: keeper farther than the reach from the ball
        dx = 0.5 - aim_x
        dy = 0.5 - aim_y
        dist = math.hypot(dx, dy)
        if dist > 0:
            keeper_x = aim_x + dx * 1.5 * KEEPER_REACH / dist
            keeper_y = aim_y + dy * 1.5 * KEEPER_REACH / dist
        else:
            keeper_x = 0.5
            keeper_y = 0.5
        keeper_x = _clamp(keeper_x, GOAL_X0, GOAL_X1)
        keeper_y = _clamp(keeper_y, GOAL_Y0, GOAL_Y1)
        return ShotResult("goal", None, ball_x, ball_y, keeper_x, keeper_y, 0.0, speed)

    # Saved: keeper within reach of the ball (keeper exactly on the ball)
    keeper_x = ball_x
    keeper_y = ball_y
    dist = math.hypot(keeper_x - ball_x, keeper_y - ball_y)
    save_prob = math.exp(-((dist / (KEEPER_REACH * cfg.reach_mul)) ** 2)) if dist > 0 else 1.0
    return ShotResult("saved", None, ball_x, ball_y, keeper_x, keeper_y, save_prob, speed)

def settle_shot(aim_x: float, aim_y: float, speed: str, win_prob: float, roll) -> tuple[bool, ShotResult]:
    """Settle a shot round: geometry first, then RNG.

    Parameters
    ----------
    aim_x, aim_y: aim point normalized 0..1
    speed: speed level string
    win_prob: tier win probability (0.45, 0.42, 0.38, 0.33)
    roll: callable roll(p) -> bool, production uses secrets-based _roll
    """
    # Derive speed config from the speed level string
    cfg = _speed(speed)

    # Step 1: Geometry check — classify_frame on the aim point
    miss_reason = classify_frame(aim_x, aim_y)

    # Step 2: If aim outside goal rectangle, post, or bar -> always miss
    # NO roll call; win_final = False enforced by geometry
    if miss_reason is not None:
        return False, ShotResult(
            "miss", miss_reason,
            aim_x, aim_y,
            (aim_x + 0.5) / 2,  # keeper near centre
            (aim_y + 0.5) / 2,
            0.0,
            speed)

    # Step 3: Aim inside goal — RNG decides goal vs saved
    win_final = roll(win_prob)

    # Cosmetic ball position with mild noise; kept inside goal rectangle for goal/saved
    if win_final:
        # Goal: ball inside goal rectangle, away from posts
        ball_x = _clamp(aim_x + _rng.gauss(0.0, cfg.aim_noise), GOAL_X0 + POST_W, GOAL_X1 - POST_W)
        ball_y = _clamp(aim_y + _rng.gauss(0.0, cfg.aim_noise), GOAL_Y0 + POST_W, GOAL_Y1 - POST_W)
    else:
        # Saved: ball inside goal rectangle, away from posts
        ball_x = _clamp(aim_x + _rng.gauss(0.0, cfg.aim_noise), GOAL_X0 + POST_W, GOAL_X1 - POST_W)
        ball_y = _clamp(aim_y + _rng.gauss(0.0, cfg.aim_noise), GOAL_Y0 + POST_W, GOAL_Y1 - POST_W)

    if win_final:
        # Goal: keeper farther than the reach from the ball
        dx = 0.5 - aim_x
        dy = 0.5 - aim_y
        dist = math.hypot(dx, dy)
        if dist > 0:
            keeper_x = aim_x + dx * 1.5 * KEEPER_REACH / dist
            keeper_y = aim_y + dy * 1.5 * KEEPER_REACH / dist
        else:
            keeper_x = 0.5
            keeper_y = 0.5
        keeper_x = _clamp(keeper_x, GOAL_X0, GOAL_X1)
        keeper_y = _clamp(keeper_y, GOAL_Y0, GOAL_Y1)
        miss_reason = None
        save_prob = 0.0
        result = "goal"
    else:
        # Saved: keeper within reach of the ball (ball position already set above)
        keeper_x = ball_x  # keeper at ball position (within reach)
        keeper_y = ball_y
        miss_reason = None
        dist = math.hypot(keeper_x - ball_x, keeper_y - ball_y)
        save_prob = math.exp(-((dist / (KEEPER_REACH * cfg.reach_mul)) ** 2)) if dist > 0 else 1.0
        result = "saved"

    return win_final, ShotResult(result, miss_reason, ball_x, ball_y, keeper_x, keeper_y, save_prob, speed)