from app.services.bonus_settings import compute_bonus_diram

def sm(x: float) -> int:
    return int(round(x * 100))

def test_threshold_100_percent_10():
    assert compute_bonus_diram(sm(50), 10000, 10) == 0
    assert compute_bonus_diram(sm(100), 10000, 10) == sm(10)
    assert compute_bonus_diram(sm(150), 10000, 10) == sm(15)

def test_threshold_50_percent_10():
    assert compute_bonus_diram(sm(49.99), 5000, 10) == 0
    assert compute_bonus_diram(sm(50), 5000, 10) == sm(5)
    assert compute_bonus_diram(sm(150), 5000, 10) == sm(15)

def test_integer_diram_floor():
    assert compute_bonus_diram(sm(22), 0, 10) == 220   # 22 -> 2.2 sm
    assert compute_bonus_diram(sm(45), 0, 10) == 450   # 45 -> 4.5
    assert compute_bonus_diram(sm(10), 0, 10) == 100   # 10 -> 1
    assert compute_bonus_diram(sm(20), 0, 10) == 200   # 20 -> 2
