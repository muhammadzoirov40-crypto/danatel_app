"""Pure Penalty free-aim logic. No DB/HTTP. secrets.SystemRandom only."""
from __future__ import annotations
from dataclasses import dataclass
import math, secrets
from typing import Literal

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

def resolve_shot(aim_x: float, aim_y: float, speed: str, win_prob: float = 0.5) -> ShotResult:
    """Split geometry from cosmetic keeper placement.
    
    - If aim outside goal rectangle, on post, or on bar: result="miss", no RNG roll.
    - If aim inside goal: outcome determined by win_prob RNG (secrets-based).
    - Keeper placement is cosmetic, depends on the result.
    """
    # Step 1: Check if aim point is outside goal using classify_frame
    miss_reason = classify_frame(aim_x, aim_y)
    
    # Step 2: If aim outside goal rectangle, post, or bar -> always "miss"
    if miss_reason is not None:
        # Keeper dives near centre, ball stays at aim point
        keeper_x = (aim_x + 0.5) / 2  # near centre x
        keeper_y = (aim_y + 0.5) / 2  # near centre y
        ball_x = aim_x
        ball_y = aim_y
        return ShotResult("miss", miss_reason, ball_x, ball_y, keeper_x, keeper_y, 0.0, speed)
    
    # Step 3: Aim inside goal rectangle -> outcome determined by win_prob RNG
    # Use the tier's win_prob to determine goal vs saved
    is_goal = random.random() < win_prob
    
    # Compute ball position with noise (only if we need it for cosmetic purposes)
    ball_x = _clamp(aim_x + rng.gauss(0.0, cfg.aim_noise), -1.0, 2.0)
    ball_y = _clamp(aim_y + rng.gauss(0.0, cfg.aim_noise), -1.0, 2.0)
    
    if is_goal:
        # Goal: keeper dives AWAY from the ball, farther than keeper reach
        # Place keeper in opposite direction from ball relative to centre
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
        # Saved: keeper reaches the ball point (within the reach)
        ball_x = _clamp(aim_x + rng.gauss(0.0, cfg.aim_noise), -1.0, 2.0)
        ball_y = _clamp(aim_y + rng.gauss(0.0, cfg.aim_noise), -1.0, 2.0)
        keeper_x = ball_x  # keeper at ball position (within reach)
        keeper_y = ball_y
        miss_reason = None
        # Compute save_prob for cosmetic purposes
        dist = math.hypot(keeper_x - ball_x, keeper_y - ball_y)
        save_prob = math.exp(-((dist / (KEEPER_REACH * cfg.reach_mul)) ** 2)) if dist > 0 else 1.0
        result = "saved"
    
    return ShotResult(result, miss_reason, ball_x, ball_y, keeper_x, keeper_y, save_prob, speed)
