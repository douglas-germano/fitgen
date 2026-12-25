"""The person's daily goals, in one place: the app, Otto, the clubs and the reminders must all show the same number."""
from app.modules.identity.domain.models import UserProfile
from app.modules.nutrition.domain.diet import DietPlan, DietPreference
from app.modules.nutrition.domain.hydration import HydrationGoal

DEFAULT_WATER_ML = 2500
DEFAULT_CALORIES = 2000


def water_goals(user_ids):
    """{user_id: ml} for many people in one query."""
    ids = list(user_ids)
    if not ids:
        return {}
    chosen = {row.user_id: row.daily_goal_ml for row in HydrationGoal.query.filter(HydrationGoal.user_id.in_(ids)).all()}
    return {uid: chosen.get(uid) or DEFAULT_WATER_ML for uid in ids}


def water_goal(user_id):
    row = HydrationGoal.query.filter_by(user_id=user_id).first()
    return (row.daily_goal_ml if row else None) or DEFAULT_WATER_ML


def calorie_goal(user_id):
    """What the person typed, else what their body and routine spend in a day, else a neutral 2000."""
    preference = DietPreference.query.filter_by(user_id=user_id).first()
    if preference and preference.calorie_goal:
        return int(preference.calorie_goal)
    profile = UserProfile.query.filter_by(user_id=user_id).first()
    return round(profile.tdee) if profile and profile.tdee else DEFAULT_CALORIES


def protein_goal(user_id):
    """Grams from the active meal plan, else 2 g per kg; None when neither is known."""
    plan = DietPlan.query.filter_by(user_id=user_id, is_active=True).order_by(DietPlan.created_at.desc()).first()
    try:
        planned = float((plan.macro_targets or {}).get('protein')) if plan else 0
    except (AttributeError, TypeError, ValueError):
        planned = 0
    if planned > 0:
        return planned
    profile = UserProfile.query.filter_by(user_id=user_id).first()
    return profile.current_weight_kg * 2 if profile and profile.current_weight_kg else None
