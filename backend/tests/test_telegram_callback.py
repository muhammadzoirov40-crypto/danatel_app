"""Санҷиши bridge-и fragment-и Telegram Login Widget."""

from urllib.parse import parse_qs, urlparse

from app.config import settings


def test_telegram_callback_preserves_browser_fragment(client, monkeypatch):
    monkeypatch.setattr(settings, "AUTH_PUBLIC_BASE_URL", "https://example.test")
    response = client.get("/api/auth/telegram/callback?state=state-1&next=%2Forders%2F7")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert '"https://example.test/auth/telegram/callback"' in response.text
    assert "window.location.search" in response.text
    assert "window.location.hash" in response.text


def test_telegram_start_passes_safe_next_to_return_url(client, monkeypatch):
    monkeypatch.setattr(settings, "TELEGRAM_LOGIN_BOT_ID", "123456")
    monkeypatch.setattr(settings, "TELEGRAM_LOGIN_REDIRECT_URI", "https://example.test/api/auth/telegram/callback")
    monkeypatch.setattr(settings, "AUTH_PUBLIC_BASE_URL", "https://example.test")
    response = client.get("/api/auth/telegram/start?next=%2Forders%2F7", follow_redirects=False)
    assert response.status_code == 307
    location = urlparse(response.headers["location"])
    return_to = parse_qs(location.query)["return_to"][0]
    return_query = parse_qs(urlparse(return_to).query)
    assert return_query["next"] == ["/orders/7"]
    assert "telegram_login_state=" in response.headers["set-cookie"]
