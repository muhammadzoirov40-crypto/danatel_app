"""Санҷишҳои OTP-и email: шаблон, SMTP ва маҳдудиятҳои endpoint."""

from __future__ import annotations

import smtplib
import uuid
from datetime import timedelta

from app.config import settings
from app.database import SessionLocal
from app.models import EmailLoginChallenge
from app.routers import auth_unified
from app.services import email_service
from app.time import utcnow


class RecordingSMTP:
    sent: list = []
    calls = 0

    def __init__(self, host: str, port: int, *args, **kwargs):
        self.host = host
        self.port = port
        RecordingSMTP.calls += 1

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def ehlo(self):
        return None

    def starttls(self):
        return None

    def login(self, username: str, password: str):
        return None

    def send_message(self, msg, **kwargs):
        RecordingSMTP.sent.append((msg, kwargs))
        return {}


def test_otp_preview_has_copyable_code_and_six_visual_cells(monkeypatch):
    monkeypatch.setattr(settings, "AUTH_PUBLIC_BASE_URL", "https://dcn709.dcn.tj")
    html = email_service.render_login_code_email_preview("123456", "tj")
    assert "Код барои воридшавӣ" in html
    assert 'aria-label="123456"' in html
    assert html.count('class="otp-cell"') == 6
    assert "https://dcn709.dcn.tj/icons/donatshop-logo.png" in html


def test_otp_uses_the_requested_recipient_and_both_mime_parts(monkeypatch):
    RecordingSMTP.sent.clear()
    RecordingSMTP.calls = 0
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.example.test")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USERNAME", "noreply@example.test")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "secret")
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "noreply@example.test")
    monkeypatch.setattr(settings, "AUTH_PUBLIC_BASE_URL", "https://example.test")
    monkeypatch.setattr(email_service.smtplib, "SMTP", RecordingSMTP)

    assert email_service.send_login_code_email("other-user@example.net", "012345", "en") is True
    assert len(RecordingSMTP.sent) == 1
    msg, kwargs = RecordingSMTP.sent[0]
    assert msg["To"] == "other-user@example.net"
    assert kwargs["to_addrs"] == ["other-user@example.net"]
    assert "012345" in msg["Subject"]
    assert len(msg.get_payload()) == 2
    assert "012345" in msg.get_payload()[0].get_payload(decode=True).decode("utf-8")
    assert "012345" in msg.get_payload()[1].get_payload(decode=True).decode("utf-8")


def test_otp_retries_one_transient_smtp_failure(monkeypatch):
    class FlakySMTP(RecordingSMTP):
        attempts = 0

        def send_message(self, msg, **kwargs):
            FlakySMTP.attempts += 1
            if FlakySMTP.attempts == 1:
                raise smtplib.SMTPServerDisconnected("temporary")
            return {}

    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.example.test")
    monkeypatch.setattr(settings, "SMTP_USERNAME", "noreply@example.test")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "secret")
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "noreply@example.test")
    monkeypatch.setattr(email_service.smtplib, "SMTP", FlakySMTP)
    assert email_service.send_login_code_email("retry@example.net", "654321") is True
    assert FlakySMTP.attempts == 2


def test_email_request_has_same_public_response_and_resend_limit(client, monkeypatch):
    monkeypatch.setattr(auth_unified, "send_login_code_email", lambda *args: True)
    first = f"new-{uuid.uuid4().hex}@example.net"
    second = f"new-{uuid.uuid4().hex}@example.net"
    r1 = client.post("/api/auth/email/request", json={"email": first, "language": "tj"})
    r2 = client.post("/api/auth/email/request", json={"email": second, "language": "tj"})
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json() == r2.json()

    again = client.post("/api/auth/email/request", json={"email": first, "language": "tj"})
    assert again.status_code == 429
    assert again.json()["detail"] == "resend_too_soon"
    assert int(again.headers["retry-after"]) > 0


def test_five_wrong_codes_lock_email_and_block_new_code(client, monkeypatch):
    sent: list[str] = []

    def fake_send(*args):
        sent.append(args[1])
        return True

    monkeypatch.setattr(auth_unified, "send_login_code_email", fake_send)
    email = f"locked-{uuid.uuid4().hex}@example.net"
    assert client.post("/api/auth/email/request", json={"email": email}).status_code == 200
    wrong_code = "000000" if sent[0] != "000000" else "111111"
    for _ in range(5):
        result = client.post("/api/auth/email/verify", json={"email": email, "code": wrong_code})
        assert result.status_code == 400
    locked = client.post("/api/auth/email/request", json={"email": email})
    assert locked.status_code == 429
    assert locked.json()["detail"] == "code_locked"
    assert sent and len(sent[0]) == 6 and sent[0].isdigit()


def test_successful_code_is_one_time_and_old_code_is_invalidated(client, monkeypatch):
    sent: list[str] = []

    def fake_send(*args):
        sent.append(args[1])
        return True

    monkeypatch.setattr(auth_unified, "send_login_code_email", fake_send)
    monkeypatch.setattr(auth_unified, "RESEND_INTERVAL", timedelta(0))
    email = f"one-time-{uuid.uuid4().hex}@example.net"
    client.post("/api/auth/email/request", json={"email": email})
    first_code = sent[-1]
    client.post("/api/auth/email/request", json={"email": email})
    second_code = sent[-1]
    if first_code == second_code:
        client.post("/api/auth/email/request", json={"email": email})
        second_code = sent[-1]
    assert client.post("/api/auth/email/verify", json={"email": email, "code": first_code}).status_code == 400
    assert client.post("/api/auth/email/verify", json={"email": email, "code": second_code}).status_code == 200
    assert client.post("/api/auth/email/verify", json={"email": email, "code": second_code}).status_code == 400


def test_successful_code_sets_httponly_session_cookie(client, monkeypatch):
    sent: list[str] = []
    monkeypatch.setattr(auth_unified, "send_login_code_email", lambda *args: sent.append(args[1]) or True)
    email = f"cookie-{uuid.uuid4().hex}@example.net"
    assert client.post("/api/auth/email/request", json={"email": email}).status_code == 200
    verified = client.post("/api/auth/email/verify", json={"email": email, "code": sent[-1]})
    assert verified.status_code == 200
    cookie = verified.headers.get("set-cookie", "")
    assert "danatshop_session=" in cookie
    assert "HttpOnly" in cookie
    assert client.get("/api/auth/me").status_code == 200


def test_expired_code_is_rejected(client, monkeypatch):
    sent: list[str] = []
    monkeypatch.setattr(auth_unified, "send_login_code_email", lambda *args: sent.append(args[1]) or True)
    email = f"expired-{uuid.uuid4().hex}@example.net"
    client.post("/api/auth/email/request", json={"email": email})
    with SessionLocal() as db:
        row = db.query(EmailLoginChallenge).order_by(EmailLoginChallenge.id.desc()).first()
        row.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.post("/api/auth/email/verify", json={"email": email, "code": sent[-1]}).status_code == 400


def test_email_hourly_limit_is_enforced(client, monkeypatch):
    monkeypatch.setattr(auth_unified, "send_login_code_email", lambda *args: True)
    monkeypatch.setattr(auth_unified, "RESEND_INTERVAL", timedelta(0))
    email = f"limited-{uuid.uuid4().hex}@example.net"
    responses = [client.post("/api/auth/email/request", json={"email": email}) for _ in range(6)]
    assert [response.status_code for response in responses[:5]] == [200] * 5
    assert responses[5].status_code == 429
    assert responses[5].json()["detail"] == "rate_limited"


def test_invalid_email_is_rejected_before_smtp(client, monkeypatch):
    called = False

    def fail_if_called(*args):
        nonlocal called
        called = True
        return True

    monkeypatch.setattr(auth_unified, "send_login_code_email", fail_if_called)
    result = client.post("/api/auth/email/request", json={"email": "not-an-email"})
    assert result.status_code == 422
    assert result.json()["detail"] == "email_invalid"
    assert called is False


def test_failed_new_delivery_does_not_restore_the_previous_code(client, monkeypatch):
    sent: list[str] = []

    def fake_send(*args):
        sent.append(args[1])
        return len(sent) == 1

    monkeypatch.setattr(auth_unified, "send_login_code_email", fake_send)
    monkeypatch.setattr(auth_unified, "RESEND_INTERVAL", timedelta(0))
    email = f"failed-new-{uuid.uuid4().hex}@example.net"
    assert client.post("/api/auth/email/request", json={"email": email}).status_code == 200
    old_code = sent[0]
    assert client.post("/api/auth/email/request", json={"email": email}).status_code == 503
    assert client.post("/api/auth/email/verify", json={"email": email, "code": old_code}).status_code == 400
