"""Credit store rules (2026-12-26): what's on sale, how much of a balance can be gifted, and input checks.

Pure helpers only (no DB, no network) so they are easy to test; the routes are in server.py.
"""
import re

CUSTOM_MIN, CUSTOM_MAX = 5, 500           # whole US dollars, no bonus
GIFT_MAX, GIFT_DAILY_MAX = 50, 100        # credits per gift / per sender in 24 hours
# Shown as "Soon" in the store: automatic monthly charging isn't built, so nothing here can be bought.
MONTHLY_PLANS = [
    {"id": "lite", "name": "Lite", "price_usd": 10, "credits": 11, "about": "One or two evenings a week"},
    {"id": "plus", "name": "Plus", "price_usd": 25, "credits": 28, "about": "Regular play or image making"},
    {"id": "pro", "name": "Pro", "price_usd": 60, "credits": 69, "about": "Daily GPU work"},
]


def custom_pack(amount) -> dict:
    """The pack for a custom amount. Raises ValueError outside the limits."""
    if isinstance(amount, bool) or not isinstance(amount, int) or not CUSTOM_MIN <= amount <= CUSTOM_MAX:
        raise ValueError(f"Enter a whole amount from ${CUSTOM_MIN} to ${CUSTOM_MAX}.")
    return {"id": "custom", "name": "Custom", "price_usd": amount, "credits": amount}


def bought_left(entries) -> float:
    """How much of a balance came from purchases, from the credit ledger (oldest entry first).

    Only bought credits can be gifted, or people could open many accounts and pass on each one's free credit.
    Free, gifted, code and promo credits are spent first; a gift always comes out of bought credits."""
    bought = other = 0.0
    for e in entries:
        d = float(e.get("delta") or 0)
        if d > 0:
            if e.get("kind") == "purchase":
                bought += d
            else:
                other += d
        elif e.get("kind") == "gift_out":
            bought = max(0.0, bought + d)
        else:
            from_other = min(other, -d)
            other -= from_other
            bought = max(0.0, bought + d + from_other)
    return round(bought, 4)


def clean_code(code: str) -> str:
    """A credit code as stored: capitals, digits and dashes. Raises ValueError if it can't be one."""
    c = re.sub(r"\s+", "", code or "").upper()
    if not re.fullmatch(r"[A-Z0-9-]{4,30}", c):
        raise ValueError("Codes use 4 to 30 letters, digits or dashes.")
    return c


def clean_message(text: str) -> str:
    """A gift message on one line. Links are refused, so gifts can't be used to send people to scam pages."""
    t = re.sub(r"\s+", " ", text or "").strip()[:80]
    if re.search(r"https?:|www\.|\w\.(com|net|org|in|io|co|xyz|link|ly|me|app|site|shop|info)\b", t, re.I):
        raise ValueError("Messages can't contain links.")
    return t
