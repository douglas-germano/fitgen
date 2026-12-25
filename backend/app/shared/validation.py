"""Checks for numbers that come from the app. Messages are shown to the person as they are."""
import math


def number(value, low, high, label, *, integer=False, optional=False):
    """`value` as float (or int), inside [low, high]. Raises ValueError with a message in Portuguese."""
    if value is None or value == '':
        if optional:
            return None
        raise ValueError(f'Informe {label}.')
    try:
        if isinstance(value, bool):
            raise ValueError
        result = float(str(value).replace(',', '.')) if isinstance(value, str) else float(value)
        if not math.isfinite(result):
            raise ValueError
    except (TypeError, ValueError, OverflowError):
        raise ValueError(f'Revise {label}: use apenas números.') from None
    if not low <= result <= high:
        raise ValueError(f'Revise {label}: use um valor entre {low:g} e {high:g}.')
    return round(result) if integer else result


def text(value, limit, label, *, optional=False):
    if value is None and optional:
        return None
    if not isinstance(value, str) or (not value.strip() and not optional):
        raise ValueError(f'Informe {label}.')
    value = value.strip()
    if len(value) > limit:
        raise ValueError(f'Revise {label}: use até {limit} caracteres.')
    return value
