"""Which workout of the plan comes next for this person."""
from app.modules.training.application.practices import WEEK
from app.modules.training.domain.models import WorkoutDay, WorkoutPlan, WorkoutSession
from app.shared.extensions import db
from app.shared.user_timezone import timezone_for
from app.shared.utils.timezone import local_date, today_in

NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']


def next_workout(user_id):
    """(WorkoutDay, when) with `when` as "hoje", "amanhã" or the weekday; (None, None) without an active plan."""
    plan = WorkoutPlan.query.filter_by(user_id=user_id, is_active=True).order_by(WorkoutPlan.created_at.desc()).first()
    days = WorkoutDay.query.filter_by(workout_plan_id=plan.id).order_by(WorkoutDay.order).all() if plan else []
    if not days:
        return None, None
    tz = timezone_for(user_id)
    today = today_in(tz)
    last = WorkoutSession.query.filter(
        WorkoutSession.user_id == user_id, WorkoutSession.status == 'completed',
        WorkoutSession.workout_day_id.in_([day.id for day in days]),
    ).order_by(WorkoutSession.completed_at.desc()).first()
    done_today = last.workout_day_id if last and local_date(last.completed_at, tz) == today else None

    for ahead in range(8):
        weekday = (today.weekday() + ahead) % 7
        for day in days:
            if day.day_of_week == WEEK[weekday] and not (ahead == 0 and day.id == done_today):
                return day, 'hoje' if ahead == 0 else 'amanhã' if ahead == 1 else NAMES[weekday]
    # A plan without weekdays goes in order: the one after the last done.
    position = next((i for i, day in enumerate(days) if last and day.id == last.workout_day_id), -1)
    return days[(position + 1) % len(days)], 'amanhã' if done_today else 'hoje'
