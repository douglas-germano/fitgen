"""Moves `users.subscription_expires_at` without one payment channel eating time paid through another.

A person can hold a card subscription, prepaid Pix and a store subscription over time, and all of them
share the same expiry. Each channel therefore only speaks for its own period.
"""
from datetime import datetime, timedelta

# Channels round period ends differently.
TOLERANCE = timedelta(days=1)


def extend_to(user, expires) -> None:
    """The channel paid up to `expires`: never shortens what the person already has."""
    if expires and expires > (user.subscription_expires_at or datetime.min):
        user.subscription_expires_at = expires


def end_period(user, period_end, ended_at=None) -> None:
    """The channel's period (which ran to `period_end`) is over since `ended_at`. Access that goes beyond
    that period was paid some other way and stays."""
    ended_at = ended_at or datetime.utcnow()
    current = user.subscription_expires_at
    if current and period_end and current > period_end + TOLERANCE:
        return
    user.subscription_expires_at = min(current, ended_at) if current else ended_at
