from app.games.penalty_logic import classify_frame
from app.models import PenaltyRound  # re-export check if present


def test_classify_frame():
    assert classify_frame(0.5,0.5) is None
    assert classify_frame(0.10,0.5)=="wide"
    assert classify_frame(0.5,0.20)=="over"
    assert classify_frame(0.15,0.5)=="post"
    assert classify_frame(0.5,0.22)=="bar"


def test_penalty_round_speed_level_column():
    assert hasattr(PenaltyRound, "speed_level")
    assert hasattr(PenaltyRound, "outcome")
    assert hasattr(PenaltyRound, "save_prob")
