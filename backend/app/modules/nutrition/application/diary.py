"""Saving a meal or water, with everything that follows from it (XP, streak, goal notice, challenges).

The app's screens and Otto both come through here, so a glass of water counts the same either way.
"""
import logging

from sqlalchemy import func

from app.modules.nutrition.application.goals import calorie_goal, protein_goal, water_goal
from app.modules.nutrition.domain.hydration import HydrationLog
from app.modules.nutrition.domain.models import Meal
from app.shared.extensions import db
from app.shared.user_timezone import day_window, timezone_for
from app.shared.utils.timezone import day_bounds, local_date, now_cuiaba, today_in

log = logging.getLogger(__name__)


def day_total(user_id, day, tz):
    """ml logged on `day` as lived in `tz`."""
    start, end = day_bounds(day, day, tz)
    return int(db.session.query(func.coalesce(func.sum(HydrationLog.amount_ml), 0)).filter(
        HydrationLog.user_id == user_id, HydrationLog.logged_at >= start, HydrationLog.logged_at < end).scalar())


def _side_effects(name, action):
    """The meal or the water is already saved: a failure from here on must not look like it was lost."""
    try:
        action()
    except Exception:  # noqa: BLE001
        db.session.rollback()
        log.exception('%s failed after a nutrition log', name)


def log_water(user_id, amount_ml):
    """(row, today's total, goal)."""
    from app.modules.communication.application.notification_service import NotificationService
    from app.modules.community.application import publisher
    from app.modules.gamification.application.service import GamificationService

    row = HydrationLog(user_id=user_id, amount_ml=amount_ml, logged_at=now_cuiaba())
    db.session.add(row)
    db.session.commit()

    tz = timezone_for(user_id)
    today = local_date(row.logged_at, tz)
    total, goal = day_total(user_id, today, tz), water_goal(user_id)
    reached = total >= goal

    if reached and total - amount_ml < goal:  # only the glass that crosses the line
        _side_effects('water notice', lambda: NotificationService.trigger_notification(
            user_id=user_id, type='goal', title='Meta de água atingida',
            message=f'Você chegou aos {goal} ml de hoje.', link_type='hydration'))
    _side_effects('water streak', lambda: GamificationService.handle_activity(user_id, 'hydration_log', is_goal_met=reached))
    if reached:
        publisher.on_hydration_goal(user_id, total, goal, today)
    return row, total, goal


def log_meal(user_id, *, name, meal_type=None, calories=0, protein=0, carbs=0, fats=0, by_ai=False, consumed_at=None):
    from app.modules.communication.application.notification_service import NotificationService
    from app.modules.gamification.application.service import GamificationService

    now = now_cuiaba()
    meal = Meal(user_id=user_id, name=name, meal_type=meal_type, calories=calories, protein_g=protein, carbs_g=carbs,
                fat_g=fats, analyzed_by_ai=by_ai, created_at=now, consumed_at=consumed_at or now)
    db.session.add(meal)
    db.session.commit()

    tz = timezone_for(user_id)
    if local_date(meal.consumed_at, tz) != today_in(tz):
        return meal  # a forgotten meal of another day enters that day's record, not today's streak

    def goal_notices():
        start, end = day_window(user_id)
        totals = db.session.query(func.coalesce(func.sum(Meal.calories), 0), func.coalesce(func.sum(Meal.protein_g), 0)).filter(
            Meal.user_id == user_id, Meal.consumed_at >= start, Meal.consumed_at < end).one()
        # Only the meal that crosses the line speaks; the ones after it stay quiet.
        calories_goal, protein_target = calorie_goal(user_id), protein_goal(user_id)
        if totals[0] > calories_goal >= totals[0] - (calories or 0):
            NotificationService.trigger_notification(
                user_id=user_id, type='system', title='Calorias do dia',
                message=f'Você passou da sua estimativa de {calories_goal} kcal de hoje.', link_type='nutrition')
        if protein_target and totals[1] >= protein_target > totals[1] - (protein or 0):
            NotificationService.trigger_notification(
                user_id=user_id, type='goal', title='Meta de proteína atingida',
                message=f'Você já soma {int(totals[1])} g de proteína hoje.', link_type='nutrition')

    _side_effects('meal notice', goal_notices)
    _side_effects('meal streak', lambda: GamificationService.handle_activity(user_id, 'meal_log'))
    return meal
