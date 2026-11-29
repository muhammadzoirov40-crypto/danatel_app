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
    # Use module-level _rng (secrets.SystemRandom) for aim noise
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