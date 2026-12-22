"""
Email service - SMTP (Tajik language HTML template)
If SMTP not configured, email silently skipped.
"""
from __future__ import annotations

import logging
import re
import smtplib
from pathlib import Path
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.utils import formatdate, make_msgid
from html import escape

from app.config import settings
from app.i18n.email import OTP_EMAIL_TEXTS, normalize_email_language

logger = logging.getLogger(__name__)


def _send_login_code_email_legacy(to_email: str, code: str) -> bool:
    """Send a branded, responsive OTP email with a plain-text fallback."""
    recipient_domain = to_email.rsplit("@", 1)[-1].lower() if "@" in to_email else "unknown"
    envelope_from = (settings.SMTP_USERNAME or settings.SMTP_FROM_EMAIL or "").strip()
    from_email = (settings.SMTP_FROM_EMAIL or envelope_from).strip()
    logo_url = f"{settings.AUTH_PUBLIC_BASE_URL.rstrip('/')}/icons/donatshop-logo.png" if settings.AUTH_PUBLIC_BASE_URL else ""
    safe_code = escape(code)
    safe_logo = escape(logo_url, quote=True)
    plain_body = (
        f"Коди тасдиқи Donat.shop: {code}\n\n"
        "Ин кодро дар саҳифаи воридшавӣ ворид кунед. Код баъди 10 дақиқа бекор мешавад.\n"
        "Агар ин дархост аз шумо набошад, ин паёмро нодида гиред."
    )
    logo_block = (
        f'<img src="{safe_logo}" width="72" height="72" alt="Donat.shop" '
        'style="display:block;width:72px;height:72px;border:0;border-radius:18px;margin:0 auto 18px;" />'
        if safe_logo else
        '<div style="font-size:24px;font-weight:800;color:#ffffff;margin:0 0 18px;">Donat.shop</div>'
    )
    html_body = f'''<!doctype html>
<html lang="tg">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>Коди тасдиқи Donat.shop</title>
  <style>
    @media screen and (max-width: 600px) {{
      .email-shell {{ width:100% !important; }}
      .email-card {{ padding:28px 20px !important; }}
      .otp-code {{ font-size:34px !important; letter-spacing:8px !important; }}
    }}
  </style>
</head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:Arial,Helvetica,sans-serif;color:#17233f;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Коди воридшавии Donat.shop</div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#eef3fb;">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" class="email-shell" style="width:100%;max-width:600px;">
        <tr><td class="email-card" style="padding:40px 34px;background:#081634;background:linear-gradient(145deg,#102b66 0%,#07142f 62%,#050b1e 100%);border-radius:24px;box-shadow:0 18px 50px rgba(13,35,84,.24);text-align:center;">
          {logo_block}
          <div style="font-size:24px;line-height:30px;font-weight:800;color:#ffffff;">Donat.shop</div>
          <div style="margin-top:8px;font-size:15px;line-height:23px;color:#b9c9ef;">Коди тасдиқи воридшавӣ</div>
          <div class="otp-code" style="margin:26px 0 20px;padding:18px 14px;border:1px solid rgba(143,177,255,.35);border-radius:16px;background:rgba(255,255,255,.09);color:#ffffff;font-size:40px;line-height:44px;font-weight:800;letter-spacing:10px;">{safe_code}</div>
          <div style="font-size:14px;line-height:22px;color:#d6e0fa;">Ин код баъди <strong style="color:#ffffff;">10 дақиқа</strong> бекор мешавад.</div>
          <div style="margin-top:24px;padding-top:20px;border-top:1px solid rgba(190,210,255,.16);font-size:12px;line-height:19px;color:#8fa6d6;">Агар ин дархост аз шумо набошад, паёмро нодида гиред. Кодро ба каси дигар нафиристед.</div>
        </td></tr>
        <tr><td align="center" style="padding:18px 12px 0;font-size:11px;line-height:17px;color:#7484a6;">© Donat.shop</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>'''
    msg = MIMEMultipart("alternative")
    msg["Subject"] = "Коди тасдиқи Donat.shop"
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{from_email}>"
    msg["To"] = to_email
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid()
    msg["Reply-To"] = from_email
    msg["Auto-Submitted"] = "auto-generated"
    msg.attach(MIMEText(plain_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    # Қатъи кӯтоҳи SMTP барои email-и дигар набояд дархостро шикаст диҳад.
    # Ҳадди аксар як такрор мешавад, то код дубора фиристода нашавад.
    for attempt in (1, 2):
        try:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                refused = server.send_message(
                    msg,
                    from_addr=envelope_from or from_email,
                    to_addrs=[to_email],
                )
                if refused:
                    logger.error(
                        "Login code SMTP refused recipient: domain=%s count=%d",
                        recipient_domain,
                        len(refused),
                    )
                    return False
            logger.info(
                "Login code accepted by SMTP: recipient_domain=%s attempt=%d",
                recipient_domain,
                attempt,
            )
            return True
        except (smtplib.SMTPException, OSError):
            if attempt == 1:
                logger.warning(
                    "Login code SMTP temporary failure; retrying: recipient_domain=%s",
                    recipient_domain,
                    exc_info=True,
                )
                continue
            logger.exception(
                "Login code email delivery failed: recipient_domain=%s",
                recipient_domain,
            )
            return False
    return False


_OTP_TEMPLATE_DIR = Path(__file__).resolve().parents[1] / "templates" / "email"
_TEMPLATE_TOKEN = re.compile(r"\{\{([a-z_]+)\}\}")


def _render_otp_template(name: str, values: dict[str, str], *, html: bool) -> str:
    """Шаблони OTP-ро мехонад ва ҳамаи подстановкаро бехатар мегузорад."""
    template = (_OTP_TEMPLATE_DIR / name).read_text(encoding="utf-8")
    raw_keys = {"logo_block", "code_cells"} if html else set()

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        value = values.get(key, "")
        return value if key in raw_keys else (escape(value) if html else value)

    return _TEMPLATE_TOKEN.sub(replace, template)


def _otp_code_cells(code: str) -> str:
    cells: list[str] = []
    for digit in code:
        cells.append(
            '<td class="otp-cell" style="width:48px;height:56px;background:#eaf1ff;'
            'border:1px solid #b7caf2;border-radius:10px;text-align:center;'
            'font-family:Consolas,Monaco,"Courier New",monospace;font-size:32px;'
            'line-height:56px;font-weight:800;color:#14213d;">'
            f"{escape(digit)}</td>"
        )
    return '<td class="otp-cell-spacer" style="width:6px;font-size:0;line-height:0;">&nbsp;</td>'.join(cells)


def _otp_template_values(code: str, language: str = "tj") -> tuple[dict[str, str], dict[str, str]]:
    language = normalize_email_language(language)
    text = OTP_EMAIL_TEXTS[language]
    site_url = (settings.AUTH_PUBLIC_BASE_URL or settings.FRONTEND_URL or "").strip().rstrip("/")
    from_email = (settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME or "").strip()
    minutes = "10"
    logo_url = f"{site_url}/icons/donatshop-logo.png" if site_url else ""
    logo_block = (
        f'<img src="{escape(logo_url, quote=True)}" width="72" height="72" alt="Donatshop" '
        'style="display:block;width:72px;height:72px;border:0;border-radius:16px;margin:0 auto 18px;" />'
        if logo_url
        else '<div style="margin:0 0 18px;font-size:26px;line-height:32px;font-weight:800;color:#14213d;">Donatshop</div>'
    )
    values = {
        "language": language,
        "code": code,
        "minutes": minutes,
        "site_url": site_url,
        "logo_block": logo_block,
        "code_cells": _otp_code_cells(code),
        "title": text["title"],
        "preheader": text["preheader"],
        "intro": text["intro"].format(minutes=minutes),
        "intro_expiry": text["expiry"].format(minutes=minutes),
        "cta": text["cta"],
        "warning": text["warning"],
        "footer": text["footer"].format(site_url=site_url),
        "support": text["support"].format(support_email=from_email),
    }
    return values, text


def render_login_code_email_preview(code: str = "123456", language: str = "tj") -> str:
    """HTML-и пешнамоишро месозад; фиристодани email иҷро намешавад."""
    values, _ = _otp_template_values(code, language)
    return _render_otp_template("otp.html", values, html=True)


def _send_login_code_email_html(to_email: str, code: str, language: str = "tj") -> bool:
    """OTP-и 6-рақамаро бо HTML + text/plain тавассути SMTP мефиристад."""
    recipient_domain = to_email.rsplit("@", 1)[-1].lower() if "@" in to_email else "unknown"
    envelope_from = (settings.SMTP_USERNAME or settings.SMTP_FROM_EMAIL or "").strip()
    from_email = (settings.SMTP_FROM_EMAIL or envelope_from).strip()
    values, text = _otp_template_values(code, language)
    html_body = _render_otp_template("otp.html", values, html=True)
    plain_body = _render_otp_template("otp.txt", values, html=False)

    msg = MIMEMultipart("alternative")
    msg["Subject"] = text["subject"].format(code=code)
    msg["From"] = f"{settings.SMTP_FROM_NAME or 'Donatshop'} <{from_email}>"
    msg["To"] = to_email
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid()
    msg["Reply-To"] = from_email
    msg["Auto-Submitted"] = "auto-generated"
    msg.attach(MIMEText(plain_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    for attempt in (1, 2, 3):
        try:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                refused = server.send_message(
                    msg,
                    from_addr=envelope_from or from_email,
                    to_addrs=[to_email],
                )
                if refused:
                    logger.error(
                        "Login code SMTP refused recipient: domain=%s count=%d",
                        recipient_domain,
                        len(refused),
                    )
                    return False
            logger.info(
                "Login code accepted by SMTP: recipient_domain=%s attempt=%d",
                recipient_domain,
                attempt,
            )
            return True
        except (smtplib.SMTPException, OSError):
            if attempt < 3:
                logger.warning(
                    "Login code SMTP temporary failure; retrying: recipient_domain=%s attempt=%d",
                    recipient_domain,
                    attempt,
                    exc_info=True,
                )
                continue
            logger.exception(
                "Login code email delivery failed: recipient_domain=%s",
                recipient_domain,
            )
            return False
    return False


def send_login_code_email(to_email: str, code: str, language: str = "tj") -> bool:
    """Коди якдафъаинаи Login-ро тавассути SMTP мефиристад."""
    if not settings.SMTP_HOST or not settings.SMTP_USERNAME or not settings.SMTP_PASSWORD:
        logger.error(
            "Login code email is unavailable: SMTP configuration is incomplete "
            "(host=%s, username=%s, password_set=%s)",
            bool(settings.SMTP_HOST),
            bool(settings.SMTP_USERNAME),
            bool(settings.SMTP_PASSWORD),
        )
        return False
    return _send_login_code_email_html(to_email, code, language)


def send_balance_topup_email(
    to_email: str,
    user_id: int,
    amount_added: float,
    new_balance: float,
    date_str: str,
) -> bool:
    """Send balance top-up notification email to user."""
    if not settings.SMTP_HOST or not settings.SMTP_USERNAME:
        # SMTP not configured -> silently skip
        return False

    subject = "✅ Balansi shumo azoda shud"

    html_body = f"""    <!DOCTYPE html>
    <html lang="tj">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Balansi shumo azoda shud</title>
        <style>
            body {{
                font-family: 'Onest', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                max-width: 600px;
                margin: 0 auto;
                background-color: #f3f4f6;
                padding: 24px;
                border-radius: 8px;
            }}
            .card {{
                background-color: #ffffff;
                border-radius: 12px;
                padding: 32px;
                box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
            }}
            .header {{
                display: flex;
                align-items: center;
                gap: 12px;
                margin-bottom: 24px;
            }}
            .icon {{
                font-size: 32px;
            }}
            h1 {{
                color: #1f2937;
                margin: 0;
                font-size: 24px;
                font-weight: 700;
            }}
            .badge {{
                display: inline-block;
                background-color: #dcfce7;
                color: #166534;
                padding: 4px 12px;
                border-radius: 9999px;
                font-size: 12px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                margin-top: 12px;
            }}
            table {{
                width: 100%;
                border-collapse: collapse;
                margin-top: 24px;
            }}
            td {{
                padding: 12px 0;
                border-bottom: 1px solid #e5e7eb;
                font-size: 14px;
            }}
            td:first-child {{
                color: #6b7280;
                font-weight: 500;
                width: 40%;
            }}
            td:last-child {{
                text-align: right;
                font-weight: 700;
                color: #1f2937;
            }}
            tr:last-child td {{
                border-bottom: none;
            }}
            .amount {{
                color: #16a34a;
                font-weight: 800;
            }}
            .footer {{
                margin-top: 24px;
                padding-top: 16px;
                border-top: 1px solid #e5e7eb;
                color: #9ca3af;
                font-size: 13px;
                line-height: 1.5;
            }}
            .footer a {{
                color: #2563eb;
                text-decoration: none;
            }}
            .footer a:hover {{
                text-decoration: underline;
            }}
        </style>
    </head>
    <body>
        <div class="card">
            <div class="header">
                <span class="icon">✅</span>
                <div>
                    <h1>Balansi shumo azoda shud</h1>
                    <span class="badge">Tasdiqshuda</span>
                </div>
            </div>
            <table>
                <tr>
                    <td>User ID</td>
                    <td>{user_id}</td>
                </tr>
                <tr>
                    <td>Ilozashuda (TJS)</td>
                    <td class="amount">{amount_added:,.2f} somonˇi</td>
                </tr>
                <tr>
                    <td>Balansi jor'ˍ</td>
                    <td class="amount">{new_balance:,.2f} somonˇi</td>
                </tr>
                <tr>
                    <td>Sana</td>
                    <td>{date_str}</td>
                </tr>
            </table>
            <div class="footer">
                <p>Balansi shumo muvaffaqiyat shud.</p>
                <p>Agar in amaliot ro na khud kardid, lotfan ba admin rabta kuned.</p>
                <p>
                    <a href="{settings.FRONTEND_URL}/profile">Ba profil boraved</a>
                </p>
            </div>
        </div>
    </body>
    </html>
    """

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
        msg["To"] = to_email
        msg["Date"] = formatdate(localtime=True)

        msg.attach(MIMEText(html_body, "html", "utf-8"))

        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
            server.starttls()
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(msg)

        return True

    except Exception:
        # Email failure won't block balance credit
        return False


def send_balance_admin_email(
    *,
    to_email: str,
    user_id: int,
    user_label: str,
    amount: float,
    new_balance: float,
    reason: str,
    admin_label: str,
    date_str: str,
) -> bool:
    """
    📩 Огоҳиномаи EMAIL барои админ ҳангоми ПУР КАРДАНИ баланси корбар.

    Тафсилоти маблағ: корбари ҳадаф · маблағи илова · баланси нав ·
    сабаб · кӣ илова кард · сана.
    SMTP холӣ → False (хомӯш, бе хатогӣ) — ҷавоби админро бозмедорад.
    """
    if not settings.SMTP_HOST or not settings.SMTP_USERNAME:
        return False

    # XSS: сабаб ва номҳо аз админ/корбар меоянд → ҳатмӣ escape
    _user = escape(f"{user_label} (ID {user_id})")
    _reason = escape(reason or "—")
    _admin = escape(admin_label or "—")
    _date = escape(date_str or "—")

    subject = "💰 Баланс пур карда шуд"

    html_body = f"""    <!DOCTYPE html>
    <html lang="tj">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Баланс пур карда шуд</title>
        <style>
            body {{
                font-family: 'Onest', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                max-width: 600px;
                margin: 0 auto;
                background-color: #f3f4f6;
                padding: 24px;
                border-radius: 8px;
            }}
            .card {{
                background-color: #ffffff;
                border-radius: 12px;
                padding: 32px;
                box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
            }}
            .header {{
                display: flex;
                align-items: center;
                gap: 12px;
                margin-bottom: 24px;
            }}
            .icon {{ font-size: 32px; }}
            h1 {{
                color: #1f2937;
                margin: 0;
                font-size: 24px;
                font-weight: 700;
            }}
            .badge {{
                display: inline-block;
                background-color: #dbeafe;
                color: #1e40af;
                padding: 4px 12px;
                border-radius: 9999px;
                font-size: 12px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                margin-top: 12px;
            }}
            table {{
                width: 100%;
                border-collapse: collapse;
                margin-top: 24px;
            }}
            td {{
                padding: 12px 0;
                border-bottom: 1px solid #e5e7eb;
                font-size: 14px;
            }}
            td:first-child {{
                color: #6b7280;
                font-weight: 500;
                width: 42%;
            }}
            td:last-child {{
                text-align: right;
                font-weight: 700;
                color: #1f2937;
            }}
            tr:last-child td {{ border-bottom: none; }}
            .amount {{
                color: #2563eb;
                font-weight: 800;
            }}
            .footer {{
                margin-top: 24px;
                padding-top: 16px;
                border-top: 1px solid #e5e7eb;
                color: #9ca3af;
                font-size: 13px;
                line-height: 1.5;
            }}
        </style>
    </head>
    <body>
        <div class="card">
            <div class="header">
                <span class="icon">💰</span>
                <div>
                    <h1>Баланс пур карда шуд</h1>
                    <span class="badge">Илова карда шуд</span>
                </div>
            </div>
            <table>
                <tr>
                    <td>Корбар</td>
                    <td>{_user}</td>
                </tr>
                <tr>
                    <td>Маблағи илова</td>
                    <td class="amount">{amount:,.2f} сомонӣ</td>
                </tr>
                <tr>
                    <td>Баланси нав</td>
                    <td class="amount">{new_balance:,.2f} сомонӣ</td>
                </tr>
                <tr>
                    <td>Сабаб</td>
                    <td>{_reason}</td>
                </tr>
                <tr>
                    <td>Илова кард</td>
                    <td>{_admin}</td>
                </tr>
                <tr>
                    <td>Сана</td>
                    <td>{_date}</td>
                </tr>
            </table>
            <div class="footer">
                <p>Ин огоҳинома аз ҷониби системаи Danatel.tj автоматӣ фиристода шуд.</p>
            </div>
        </div>
    </body>
    </html>
    """

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
        msg["To"] = to_email
        msg["Date"] = formatdate(localtime=True)

        msg.attach(MIMEText(html_body, "html", "utf-8"))

        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
            server.starttls()
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(msg)

        return True

    except Exception:
        # Email failure won't block balance credit
        return False
