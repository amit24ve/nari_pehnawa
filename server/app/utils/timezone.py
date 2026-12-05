"""Centralized timezone utilities for Nari Pehnawa (Asia/Kolkata / IST).

Storage rule:
- Always store absolute moments in MongoDB as UTC (`now_utc()`).
- Convert to `Asia/Kolkata` (`IST`, UTC+05:30) at display, export, invoice,
  and Indian calendar-date boundary calculations.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Optional, Tuple, Union
from zoneinfo import ZoneInfo

APP_TIMEZONE = "Asia/Kolkata"
IST = ZoneInfo(APP_TIMEZONE)
UTC = timezone.utc


def now_utc() -> datetime:
    """Return the current timezone-aware UTC datetime for DB storage."""
    return datetime.now(UTC)


def now_ist() -> datetime:
    """Return the current timezone-aware IST (Asia/Kolkata) datetime."""
    return datetime.now(IST)


def ensure_utc(value: Union[datetime, date, str, None]) -> Optional[datetime]:
    """Normalize a datetime, date, or ISO string to a timezone-aware UTC datetime.

    Naive datetimes (e.g. PyMongo BSON dates) and ISO strings without an explicit
    offset are treated as UTC.
    """
    if value is None or value == "":
        return None

    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)

    if isinstance(value, date):
        # Date-only values represent an IST calendar date start.
        return datetime.combine(value, time.min, tzinfo=IST).astimezone(UTC)

    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        try:
            parsed = datetime.fromisoformat(raw)
        except ValueError:
            for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d/%m/%Y"):
                try:
                    parsed = datetime.strptime(raw, fmt)
                    break
                except ValueError:
                    continue
            else:
                return None
        if parsed.tzinfo is None:
            # Plain YYYY-MM-DD strings represent IST calendar dates.
            if len(value.strip()) == 10 and value.strip()[4] == "-":
                return parsed.replace(tzinfo=IST).astimezone(UTC)
            return parsed.replace(tzinfo=UTC)
        return parsed.astimezone(UTC)

    return None


def to_ist(value: Union[datetime, date, str, None]) -> Optional[datetime]:
    """Convert any datetime/ISO string to timezone-aware IST (Asia/Kolkata)."""
    utc_dt = ensure_utc(value)
    if utc_dt is None:
        return None
    return utc_dt.astimezone(IST)


def format_ist_datetime(value: Union[datetime, date, str, None], fallback: str = "-") -> str:
    """Format a timestamp as '30 Nov 2026, 10:30 AM IST'."""
    dt = to_ist(value)
    if dt is None:
        return fallback
    return dt.strftime("%d %b %Y, %I:%M %p") + " IST"


def format_ist_date(value: Union[datetime, date, str, None], fallback: str = "-") -> str:
    """Format a timestamp as '30 Nov 2026' in IST."""
    dt = to_ist(value)
    if dt is None:
        return fallback
    return dt.strftime("%d %b %Y")


def format_ist_invoice_date(value: Union[datetime, date, str, None]) -> str:
    """Format a timestamp as 'DD/MM/YYYY' in IST for GST invoices."""
    dt = to_ist(value) or now_ist()
    return dt.strftime("%d/%m/%Y")


def format_ist_csv(value: Union[datetime, date, str, None], fallback: str = "") -> str:
    """Format a timestamp as 'YYYY-MM-DD HH:MM:SS IST' for CSV exports."""
    dt = to_ist(value)
    if dt is None:
        return fallback
    return dt.strftime("%Y-%m-%d %H:%M:%S IST")


def isoformat_utc(value: Union[datetime, date, str, None]) -> Optional[str]:
    """Return an ISO-8601 UTC string with 'Z' suffix."""
    dt = ensure_utc(value)
    if dt is None:
        return None
    return dt.isoformat().replace("+00:00", "Z")


def isoformat_ist(value: Union[datetime, date, str, None]) -> Optional[str]:
    """Return an ISO-8601 IST string with '+05:30' offset."""
    dt = to_ist(value)
    if dt is None:
        return None
    return dt.isoformat()


def ist_day_bounds_utc(
    range_key: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> Tuple[Optional[datetime], Optional[datetime]]:
    """Return (start_utc, end_utc) matching Indian calendar dates in UTC.

    Supports range_key in: 'today', '24h', 'yesterday', '7d', '7days', '30d',
    '30days', 'this_week', 'this_month', 'all', or explicit YYYY-MM-DD
    start_date / end_date strings (interpreted as IST dates).
    """
    current_ist = now_ist()
    today_ist_start = datetime.combine(current_ist.date(), time.min, tzinfo=IST)

    if start_date or end_date:
        start_utc = None
        end_utc = None
        if start_date:
            s_raw = start_date.strip()
            if len(s_raw) == 10:
                s_dt = datetime.strptime(s_raw, "%Y-%m-%d").replace(tzinfo=IST)
            else:
                s_dt = to_ist(s_raw) or today_ist_start
            start_utc = s_dt.astimezone(UTC)
        if end_date:
            e_raw = end_date.strip()
            if len(e_raw) == 10:
                e_dt = datetime.combine(
                    datetime.strptime(e_raw, "%Y-%m-%d").date(),
                    time(23, 59, 59, 999999),
                    tzinfo=IST,
                )
            else:
                e_dt = to_ist(e_raw) or current_ist
            end_utc = e_dt.astimezone(UTC)
        return start_utc, end_utc

    key = (range_key or "all").strip().lower()
    if key in ("all", ""):
        return None, None
    if key == "today":
        return today_ist_start.astimezone(UTC), current_ist.astimezone(UTC)
    if key == "24h":
        return (current_ist - timedelta(hours=24)).astimezone(UTC), current_ist.astimezone(UTC)
    if key == "yesterday":
        y_start = today_ist_start - timedelta(days=1)
        y_end = today_ist_start - timedelta(microseconds=1)
        return y_start.astimezone(UTC), y_end.astimezone(UTC)
    if key in ("7d", "7days", "week"):
        start = today_ist_start - timedelta(days=6)
        return start.astimezone(UTC), current_ist.astimezone(UTC)
    if key == "this_week":
        # Monday = 0 in Python weekday()
        start = today_ist_start - timedelta(days=today_ist_start.weekday())
        return start.astimezone(UTC), current_ist.astimezone(UTC)
    if key in ("30d", "30days", "month"):
        start = today_ist_start - timedelta(days=29)
        return start.astimezone(UTC), current_ist.astimezone(UTC)
    if key == "this_month":
        start = today_ist_start.replace(day=1)
        return start.astimezone(UTC), current_ist.astimezone(UTC)

    return None, None
