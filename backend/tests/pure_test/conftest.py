"""Conftest for pure penalty free-aim tests.

Ensures penalty_logic is importable without app.main/db.
"""
import sys
from pathlib import Path

_BACKEND = Path(__file__).parent.parent / "backend"
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))
_BACKEND_APP = _BACKEND / "app"
if str(_BACKEND_APP) not in sys.path:
    sys.path.insert(0, str(_BACKEND_APP))
