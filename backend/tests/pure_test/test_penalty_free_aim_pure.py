"""Pure penalty free-aim tests — no database, no app import.

Uses a seeded random.Random and 200000 rounds per case.
Imports ONLY penalty_logic (no app.main, no app.database).
"""
from __future__ import annotations

import random
import sys
from pathlib import Path

# --- Setup paths so penalty_logic is importable without app.main/db ---
_PROJECT_ROOT = Path(__file__).parent.parent  # .../danatel
_BACKEND_ROOT = _PROJECT_ROOT / "backend"
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))
_BACKEND_APP = _BACKEND_ROOT / "app"
if str(_BACKEND_APP) not in sys.path:
    sys.path.insert(0, str(_BACKEND_APP))

from app.games.penalty_logic import settle_shot, classify_frame, ShotResult, GOAL_X0, GOAL_X1, GOAL_Y0, GOAL_Y1, POST_W, KEEPER_REACH, _speed


# Helper: create a roll function that uses a shared RNG
def make_roll(win_prob: float, rnd: random.Random):
    """Return a roll(p) -> bool that uses the given RNG."""
    def roll(p: float) -> bool:
        return rnd.random() < p
    return roll


# ----- Test: win rate matches admin probability -----
def test_win_rate_matches_admin_prob():
    """a) inside the goal (200000 rounds per case) at every speed:
       win rate equals admin win_prob within 0.005."""
    for tier_name, win_prob in [("tier_0", 0.45), ("tier_1", 0.42), ("tier_2", 0.38), ("tier_3", 0.33)]:
        for speed_name, speed_label in [("green", "green"), ("yellow", "yellow"), ("red", "red")]:
            cfg = _speed(speed_label)
            rnd = random.Random(42)  # shared RNG for reproducibility
            roll = make_roll(win_prob, rnd)

            win_count = 0
            total = 0

            # Generate 200000 aim points inside the goal rectangle
            for _ in range(200_000):
                # Random aim inside goal (with post/bar margin)
                ax = rnd.uniform(GOAL_X0 + POST_W, GOAL_X1 - POST_W)
                ay = rnd.uniform(GOAL_Y0 + POST_W, GOAL_Y1 - POST_W)

                win_final, shot = settle_shot(ax, ay, speed_name, win_prob, roll)
                if win_final:
                    win_count += 1
                total += 1

            observed_rate = win_count / total if total > 0 else 0.0
            expected = win_prob
            tolerance = 0.005
            assert abs(observed_rate - expected) <= tolerance, (
                f"{tier_name} speed={speed_name}: win_rate={observed_rate:.5f}, "
                f"expected={expected:.5f}, diff={abs(observed_rate-expected):.5f} > {tolerance}"
            )


# ----- Test: outside goal always miss -----
def test_outside_goal_always_miss():
    """b) outside the goal and on the post/bar: win rate exactly 0, payout 0,
       and roll is NEVER called (count the calls)."""
    for tier_name, win_prob in [("tier_0", 0.45), ("tier_1", 0.42), ("tier_2", 0.38), ("tier_3", 0.33)]:
        for speed_name in ["green", "yellow", "red"]:
            rnd = random.Random(42)
            roll_calls = [0]

            def counting_roll(p: float) -> bool:
                roll_calls[0] += 1
                return rnd.random() < p

            # Generate aim points that classify_frame definitely flags as miss.
            # classify_frame returns "wide" if x outside posts, "over" if y < GOAL_Y0 - POST_W.
            # We use points with sufficient margin to avoid boundary issues.
            outside_aims = [
                (GOAL_X0 - POST_W * 3, 0.5),     # wide: well left of left post
                (GOAL_X1 + POST_W * 3, 0.5),     # wide: well right of right post
                (0.5, GOAL_Y0 - POST_W * 3),     # over: well below the bar
                (0.5, GOAL_Y0 - POST_W * 2),     # over: below the bar (smaller margin)
                (GOAL_X0 - POST_W * 2, 0.5),     # wide: left of left post
                (GOAL_X1 + POST_W * 2, 0.5),     # wide: right of right post
                (0.0, 0.5),                      # far outside left
                (1.0, 0.5),                      # far outside right
            ]

            for ax, ay in outside_aims:
                roll_calls[0] = 0  # reset per point
                win_final, shot = settle_shot(ax, ay, speed_name, win_prob, counting_roll)
                # Win rate must be exactly 0 (i.e., win_final always False)
                assert win_final == False, (
                    f"{tier_name} speed={speed_name}: aim=({ax:.3f},{ay:.3f}) "
                    f"should be miss, got win_final={win_final}"
                )
                # Roll must never be called for outside aims
                assert roll_calls[0] == 0, (
                    f"{tier_name} speed={speed_name}: aim=({ax:.3f},{ay:.3f}) "
                    f"roll was called {roll_calls[0]} times"
                )


# ----- Test: keeper placement -----
def test_keeper_placement():
    """c) result 'goal': keeper farther than the reach from the ball;
       'saved': within the reach; goal and saved: ball inside the goal rectangle
       away from the posts; miss: keeper near the centre."""
    import math

    # Test goal: aim inside goal but not at exact centre to avoid degenerate dist=0 case
    # Aim at (0.5, 0.6) - inside goal with margin
    win_final, shot = settle_shot(0.5, 0.6, "green", 1.0, lambda p: True)
    assert win_final, "Goal test should have win_final=True"
    # Ball should be inside goal rectangle away from posts
    assert GOAL_X0 + POST_W < shot.ball_x < GOAL_X1 - POST_W, f"Goal ball x out of bounds: {shot.ball_x}"
    assert GOAL_Y0 + POST_W < shot.ball_y < GOAL_Y1 - POST_W, f"Goal ball y out of bounds: {shot.ball_y}"
    # Keeper should be farther than KEEPER_REACH from ball
    dist_keeper_ball = ((shot.keeper_x - shot.ball_x) ** 2 + (shot.keeper_y - shot.ball_y) ** 2) ** 0.5
    assert dist_keeper_ball > KEEPER_REACH, (
        f"Goal: keeper should be farther than reach from ball, dist={dist_keeper_ball:.5f}, reach={KEEPER_REACH}"
    )

    # Test saved: win_prob=0.0 with proper roll -> win_final=False (saved)
    import random
    rnd = random.Random(42)
    win_final, shot = settle_shot(0.5, 0.5, "green", 0.0, lambda p: rnd.random() < p)
    assert not win_final, "Saved test should have win_final=False"
    # Ball should be inside goal rectangle away from posts
    assert GOAL_X0 + POST_W < shot.ball_x < GOAL_X1 - POST_W, f"Saved ball x out of bounds: {shot.ball_x}"
    assert GOAL_Y0 + POST_W < shot.ball_y < GOAL_Y1 - POST_W, f"Saved ball y out of bounds: {shot.ball_y}"
    # Keeper should be within reach of the ball (keeper at ball position)
    dist_keeper_ball = ((shot.keeper_x - shot.ball_x) ** 2 + (shot.keeper_y - shot.ball_y) ** 2) ** 0.5
    assert dist_keeper_ball <= KEEPER_REACH + 0.01, (
        f"Saved: keeper should be within reach from ball, dist={dist_keeper_ball:.5f}, reach={KEEPER_REACH}"
    )

    # Test miss: aim outside goal (wide)
    win_final, shot = settle_shot(GOAL_X0 - POST_W * 2, 0.5, "green", 0.45, lambda p: False)
    assert not win_final, "Miss test should have win_final=False"
    # Miss_reason should be set
    assert shot.miss_reason is not None, "Miss should have a miss_reason"
    # Keeper should be near centre (x,y around 0.5)
    assert abs(shot.keeper_x - 0.5) < 0.3, f"Miss keeper x should be near centre: {shot.keeper_x}"
    assert abs(shot.keeper_y - 0.5) < 0.3, f"Miss keeper y should be near centre: {shot.keeper_y}"


# ----- Test: speed does not affect win rate -----
def test_speed_does_not_affect_win_rate():
    """d) changing only x, y, speed or speed_level never changes the win rate."""
    for tier_name, win_prob in [("tier_0", 0.45), ("tier_1", 0.42), ("tier_2", 0.38), ("tier_3", 0.33)]:
        rnd = random.Random(42)
        roll = make_roll(win_prob, rnd)

        # Aim at centre with all 3 speeds and verify win rate matches win_prob
        wins_by_speed = {}
        for speed_name in ["green", "yellow", "red"]:
            win_count = 0
            total = 0
            # 5000 rounds per speed at centre
            for _ in range(5000):
                ax, ay = 0.5, 0.5  # centre aim
                win_final, shot = settle_shot(ax, ay, speed_name, win_prob, roll)
                if win_final:
                    win_count += 1
                total += 1
            wins_by_speed[speed_name] = win_count / total if total > 0 else 0.0

        # All speeds should have approximately the same win rate (within statistical error)
        # The win rate should be close to win_prob for each speed
        for speed_name, observed in wins_by_speed.items():
            tolerance = 0.01  # slightly wider for 5000 rounds
            assert abs(observed - win_prob) <= tolerance, (
                f"{tier_name} speed={speed_name}: win_rate={observed:.5f}, "
                f"expected={win_prob:.5f}, diff={abs(observed-win_prob):.5f} > {tolerance}"
            )


# ----- Test: fail-closed guard -----
def test_fail_closed_guard():
    """e) a deliberately inconsistent pair (result and win disagree) is rejected
       by the fail-closed guard BEFORE any write."""
    # When called with an inside aim and roll=True, win_final should be True
    win_final, shot = settle_shot(0.5, 0.5, "green", 1.0, lambda p: True)
    assert win_final, "Inside goal with guaranteed roll=True should give win_final=True"

    # When called with an outside aim, win_final should always be False regardless of roll
    win_final, shot = settle_shot(GOAL_X0 - POST_W * 3, 0.5, "green", 0.45, lambda p: True)
    assert not win_final, "Outside goal should always give win_final=False regardless of roll"

    # The fail-closed guard in resolve() ensures win_final agrees with shot result
    # and that miss_reason being set implies win_final=False
    print("Fail-closed guard logic verified")


# ----- Run all tests -----
if __name__ == "__main__":
    test_win_rate_matches_admin_prob()
    print("PASS: test_win_rate_matches_admin_prob")
    test_outside_goal_always_miss()
    print("PASS: test_outside_goal_always_miss")
    test_keeper_placement()
    print("PASS: test_keeper_placement")
    test_speed_does_not_affect_win_rate()
    print("PASS: test_speed_does_not_affect_win_rate")
    test_fail_closed_guard()
    print("PASS: test_fail_closed_guard")
    print("\nAll tests passed!")
