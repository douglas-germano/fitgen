"""Per-user activity totals in a date window, computed from the existing logs.

Clubs and challenges mix people from different timezones. The rule: dates are calendar dates, and each person's
activity counts on the day it was where THEY live. A challenge from the 1st to the 31st gives everyone the same
31 full days, each one from midnight to midnight on that person's phone.
"""
from collections import defaultdict
from datetime import timedelta

from sqlalchemy import func

from app.shared.extensions import db
from app.shared.user_timezone import timezones_for
from app.shared.utils.timezone import day_bounds, get_today_cuiaba, local_date, today_in
from app.modules.nutrition.domain.hydration import HydrationGoal, HydrationLog
from app.modules.nutrition.domain.models import Meal
from app.modules.training.domain.models import WorkoutSession

DEFAULT_WATER_GOAL_ML = 2000


def _by_timezone(user_ids):
    """[(tzinfo, [user_id, …])]: people who share a calendar are measured together."""
    groups = defaultdict(list)
    for uid, tz in timezones_for(user_ids).items():
        groups[tz].append(uid)
    return groups.items()


def week_bounds(today=None):
    """Monday to Sunday around `today` (the viewer's, for what someone sees on their screen)."""
    today = today or get_today_cuiaba()
    start = today - timedelta(days=today.weekday())
    return start, start + timedelta(days=6)


def _workouts(user_ids, start, end):
    rows = db.session.query(WorkoutSession.user_id, func.count(WorkoutSession.id), func.coalesce(func.sum(WorkoutSession.total_duration_seconds), 0)).filter(
        WorkoutSession.user_id.in_(user_ids), WorkoutSession.status == 'completed',
        WorkoutSession.completed_at >= start, WorkoutSession.completed_at < end,
    ).group_by(WorkoutSession.user_id).all()
    return {uid: (count, int(seconds or 0)) for uid, count, seconds in rows}


def _days(model, column, user_ids, start, end, tz):
    """{user_id: {date, …}} for rows of `model` in the window."""
    days = defaultdict(set)
    for uid, at in db.session.query(model.user_id, column).filter(
            model.user_id.in_(user_ids), column >= start, column < end).all():
        days[uid].add(local_date(at, tz))
    return days


def active_days(user_ids, start, end, tz):
    days = defaultdict(set)
    for source in (
        _days(WorkoutSession, WorkoutSession.completed_at, user_ids, start, end, tz),
        _days(Meal, Meal.consumed_at, user_ids, start, end, tz),
        _days(HydrationLog, HydrationLog.logged_at, user_ids, start, end, tz),
    ):
        for uid, values in source.items():
            days[uid] |= values
    return days


def hydration_goal_days(user_ids, start, end, tz):
    goals = dict(db.session.query(HydrationGoal.user_id, HydrationGoal.daily_goal_ml).filter(
        HydrationGoal.user_id.in_(user_ids), HydrationGoal.is_active.is_(True)).all())
    totals = defaultdict(int)
    for uid, at, amount in db.session.query(HydrationLog.user_id, HydrationLog.logged_at, HydrationLog.amount_ml).filter(
            HydrationLog.user_id.in_(user_ids), HydrationLog.logged_at >= start, HydrationLog.logged_at < end).all():
        totals[uid, local_date(at, tz)] += amount or 0
    counts = defaultdict(int)
    for (uid, _day), total in totals.items():
        if total >= (goals.get(uid) or DEFAULT_WATER_GOAL_ML):
            counts[uid] += 1
    return counts


def metric_values(metric, user_ids, start_date, end_date):
    """{user_id: value} for a challenge metric, up to each person's today. Users without data get 0."""
    values = {uid: 0 for uid in user_ids}
    for tz, ids in _by_timezone(values):
        last = min(end_date, today_in(tz))
        if last >= start_date:
            values.update(_metric(metric, ids, *day_bounds(start_date, last, tz), tz))
    return values


def _metric(metric, user_ids, start, end, tz):
    if metric in ('workouts', 'workout_minutes'):
        data = _workouts(user_ids, start, end)
        index = 0 if metric == 'workouts' else 1
        values = {uid: (v[index] if index == 0 else v[index] // 60) for uid, v in data.items()}
    elif metric == 'active_days':
        values = {uid: len(days) for uid, days in active_days(user_ids, start, end, tz).items()}
    elif metric == 'hydration_days':
        values = hydration_goal_days(user_ids, start, end, tz)
    elif metric == 'meals':
        values = dict(db.session.query(Meal.user_id, func.count(Meal.id)).filter(
            Meal.user_id.in_(user_ids), Meal.consumed_at >= start, Meal.consumed_at < end,
        ).group_by(Meal.user_id).all())
    else:
        raise ValueError(f'unknown metric {metric}')
    return {uid: int(value) for uid, value in values.items()}


def weekly_ranking(user_ids, today=None):
    """[{user_id, workouts, minutes, active_days}] sorted best first, for the week around the viewer's `today`."""
    user_ids = list(user_ids)
    if not user_ids:
        return []
    start_date, end_date = week_bounds(today)
    workouts, days = {}, {}
    for tz, ids in _by_timezone(user_ids):
        start, end = day_bounds(start_date, end_date, tz)
        workouts.update(_workouts(ids, start, end))
        days.update(active_days(ids, start, end, tz))
    rows = [{
        'user_id': uid,
        'workouts': workouts.get(uid, (0, 0))[0],
        'minutes': workouts.get(uid, (0, 0))[1] // 60,
        'active_days': len(days.get(uid, ())),
    } for uid in user_ids]
    from app.modules.community.application.graph import settings_for
    for row in rows:
        settings = settings_for(row['user_id'])
        if not settings.share_workouts:
            row['workouts'] = row['minutes'] = 0
        if not settings.share_streaks:
            row['active_days'] = 0
    rows.sort(key=lambda r: (-r['workouts'], -r['active_days'], -r['minutes']))
    return rows


def trained_today(user_ids):
    """How many of `user_ids` completed a workout today (each one's own today) and share their workouts:
    the club's presence, not a ranking."""
    from app.modules.community.application.graph import settings_for
    trained = []
    for tz, ids in _by_timezone(user_ids):
        today = today_in(tz)
        trained.extend(_workouts(ids, *day_bounds(today, today, tz)))
    return sum(1 for uid in trained if settings_for(uid).share_workouts)


def last_active(user_ids):
    """{user_id: datetime of the last completed workout}."""
    rows = db.session.query(WorkoutSession.user_id, func.max(WorkoutSession.completed_at)).filter(
        WorkoutSession.user_id.in_(list(user_ids)), WorkoutSession.status == 'completed',
    ).group_by(WorkoutSession.user_id).all()
    return dict(rows)
