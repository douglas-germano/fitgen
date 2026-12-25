"""Clock and calendar rules. Two separate things live here:

* the INSTANT something happened. Most tables store it as a naive datetime on the app clock, a fixed UTC-3
  (`now_cuiaba`, an old name kept because it is used everywhere); a few store naive UTC. Neither depends on
  who logged it, so rows from people in different timezones stay comparable.
* the DAY it belongs to, which depends on the person. Convert the person's calendar day to app-clock bounds
  with `day_bounds`, or a stored instant to their date with `local_date`. Never compare a stored instant
  with a bare date: that silently means "Brasília's day".

App clock: hydration_logs.logged_at, meals.*, workout_sessions.*, body_metrics.recorded_at, chat_messages,
notifications, user_achievements, community_*. UTC: outdoor_sessions, progress_photos, exercise_logs,
workout/diet plans, users, subscriptions, referrals, feedback, audit_logs.

Whose timezone to use: app.shared.user_timezone.
"""
import re
from datetime import datetime, time, timedelta, timezone
from functools import lru_cache
from zoneinfo import ZoneInfo

# BRT - Brasília Time (UTC-3): the app clock, and the day of whoever never told us their timezone.
BRT_TZ = timezone(timedelta(hours=-3))

MAX_TIMEZONE_LENGTH = 64
_OFFSET = re.compile(r'(?:GMT|UTC)([+-])(\d{1,2}):?([0-5]\d)?')


def now_cuiaba():
    """Now on the app clock (naive UTC-3): what gets stored. For someone's "today", see `today_in`."""
    # Retorna datetime naive com hora de BRT para evitar conversão do PostgreSQL
    return datetime.now(BRT_TZ).replace(tzinfo=None)


def get_today_cuiaba():
    """The platform's own date (Brasília), e.g. the month of the official challenges. Not a person's today."""
    return now_cuiaba().date()


@lru_cache(maxsize=1024)
def parse_timezone(name):
    """tzinfo for an IANA name ("America/Manaus") or a "GMT-04:00" id, which some phones report; None if invalid."""
    if not isinstance(name, str) or not 0 < len(name) <= MAX_TIMEZONE_LENGTH:
        return None
    offset = _OFFSET.fullmatch(name)
    if offset:
        sign, hours, minutes = offset.groups()
        delta = timedelta(hours=int(hours), minutes=int(minutes or 0))
        return timezone(-delta if sign == '-' else delta) if delta <= timedelta(hours=14) else None
    try:
        return ZoneInfo(name)
    except (KeyError, ValueError, OSError):  # unknown, malformed, or a folder such as "America"
        return None


def to_local(value, tz):
    """A stored app-clock instant as an aware datetime in `tz`."""
    return value.replace(tzinfo=BRT_TZ).astimezone(tz)


def local_date(value, tz):
    """The calendar day a stored app-clock instant falls on in `tz`."""
    return to_local(value, tz).date()


def today_in(tz):
    return local_date(now_cuiaba(), tz)


def day_bounds(start_date, end_date, tz):
    """App-clock [start, end) covering `start_date`..`end_date` (inclusive) as lived in `tz`.

    Each midnight is resolved on its own, so days with 23 or 25 hours (daylight saving) come out right.
    """
    def midnight(day):
        return datetime.combine(day, time.min, tzinfo=tz).astimezone(BRT_TZ).replace(tzinfo=None)
    return midnight(start_date), midnight(end_date + timedelta(days=1))


def to_app_clock(value):
    """A datetime received from a client, ready to compare with app-clock columns (naive is already one)."""
    return value.astimezone(BRT_TZ).replace(tzinfo=None) if value.tzinfo else value


def utc_to_app_clock(value):
    return value.replace(tzinfo=timezone.utc).astimezone(BRT_TZ).replace(tzinfo=None)


def app_clock_to_utc(value):
    return value.replace(tzinfo=BRT_TZ).astimezone(timezone.utc).replace(tzinfo=None)


def iso_app_clock(value):
    """JSON for an app-clock column. Always with an offset: phones read a naive string as their own local time."""
    return value.replace(tzinfo=BRT_TZ).astimezone(timezone.utc).isoformat() if value else None


def iso_utc(value):
    """JSON for a naive UTC column, with its offset (see `iso_app_clock`)."""
    return value.replace(tzinfo=timezone.utc).isoformat() if value else None
