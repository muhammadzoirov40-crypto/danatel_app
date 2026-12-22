"""Матнҳои email-и OTP барои забонҳои интерфейси Donatshop."""

from __future__ import annotations

SUPPORTED_EMAIL_LANGUAGES = {"tj", "ru", "en", "uz"}

OTP_EMAIL_TEXTS: dict[str, dict[str, str]] = {
    "tj": {
        "subject": "Коди воридшавӣ ба Donatshop: {code}",
        "preheader": "Коди воридшавии Donatshop",
        "title": "Код барои воридшавӣ",
        "intro": "Ин кодро дар саҳифаи воридшавӣ ворид кунед. Он {minutes} дақиқа амал мекунад.",
        "expiry": "Код баъди {minutes} дақиқа бекор мешавад.",
        "cta": "Кушодани Donatshop",
        "warning": "Агар шумо кодро дархост накарда бошед, ин паёмро нодида гиред. Кодро ба касе нафиристед. Кормандони Donatshop ҳеҷ гоҳ онро намепурсанд.",
        "footer": "Donatshop · {site_url}",
        "support": "Дастгирӣ: {support_email}",
    },
    "ru": {
        "subject": "Код входа в Donatshop: {code}",
        "preheader": "Код входа в Donatshop",
        "title": "Код для входа",
        "intro": "Введите этот код на странице входа. Он действует {minutes} минут.",
        "expiry": "Код истекает через {minutes} минут.",
        "cta": "Открыть Donatshop",
        "warning": "Если вы не запрашивали код, просто проигнорируйте это письмо. Никому не сообщайте код. Сотрудники Donatshop никогда его не просят.",
        "footer": "Donatshop · {site_url}",
        "support": "Поддержка: {support_email}",
    },
    "en": {
        "subject": "Your Donatshop login code: {code}",
        "preheader": "Your Donatshop login code",
        "title": "Login code",
        "intro": "Enter this code on the login page. It expires in {minutes} minutes.",
        "expiry": "This code expires in {minutes} minutes.",
        "cta": "Open Donatshop",
        "warning": "If you did not request this code, ignore this email. Never share the code. Donatshop staff will never ask for it.",
        "footer": "Donatshop · {site_url}",
        "support": "Support: {support_email}",
    },
    "uz": {
        "subject": "Donatshop kirish kodi: {code}",
        "preheader": "Donatshop kirish kodi",
        "title": "Kirish kodi",
        "intro": "Ushbu kodni kirish sahifasiga kiriting. Kod {minutes} daqiqa amal qiladi.",
        "expiry": "Kod {minutes} daqiqadan keyin bekor bo‘ladi.",
        "cta": "Donatshop-ni ochish",
        "warning": "Agar siz kodni so‘ramagan bo‘lsangiz, bu xatni e’tiborsiz qoldiring. Kodni hech kimga bermang. Donatshop xodimlari uni so‘ramaydi.",
        "footer": "Donatshop · {site_url}",
        "support": "Qo‘llab-quvvatlash: {support_email}",
    },
}


def normalize_email_language(value: str | None) -> str:
    """Забонро ба яке аз маҳаллисозиҳои email табдил медиҳад."""
    candidate = (value or "").strip().lower().replace("-", "_").split("_")[0]
    return candidate if candidate in SUPPORTED_EMAIL_LANGUAGES else "tj"
