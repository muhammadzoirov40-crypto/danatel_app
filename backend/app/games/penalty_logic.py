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

def resolve_shot(aim_x: float, aim_y: float, speed: str) -> ShotResult:
    cfg = _speed(speed)
    ball_x = _clamp(aim_x + _rng.gauss(0.0, cfg.aim_noise), -1.0, 2.0)
    ball_y = _clamp(aim_y + _rng.gauss(0.0, cfg.aim_noise), -1.0, 2.0)
    target_x = _clamp(ball_x, GOAL_X0, GOAL_X1)
    target_y = _clamp(ball_y, GOAL_Y0, GOAL_Y1)
    if _rng.random() < MISREAD_P:
        keeper_x = _rng.uniform(GOAL_X0, GOAL_X1); keeper_y = _rng.uniform(GOAL_Y0, GOAL_Y1)
    else:
        keeper_x = _clamp(target_x + _rng.gauss(0.0, cfg.read_sigma), GOAL_X0, GOAL_X1)
        keeper_y = _clamp(target_y + _rng.gauss(0.0, cfg.read_sigma), GOAL_Y0, GOAL_Y1)
    miss_reason = classify_frame(ball_x, ball_y)
    if miss_reason is not None:
        return ShotResult("miss", miss_reason, ball_x, ball_y, keeper_x, keeper_y, 0.0, speed)
    dist = math.hypot(keeper_x - ball_x, keeper_y - ball_y)
    save_prob = math.exp(-((dist / (KEEPER_REACH * cfg.reach_mul)) ** 2))
    saved = _rng.random() < save_prob
    return ShotResult("saved" if saved else "goal", None, ball_x, ball_y, keeper_x, keeper_y, save_prob, speed)
