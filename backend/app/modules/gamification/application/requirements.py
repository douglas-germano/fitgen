"""What each achievement of the catalog (ACHIEVEMENTS_DATA in app/commands.py) asks for, measured from the person's records."""
from collections import defaultdict
from datetime import timedelta

from sqlalchemy import func

from app.modules.analytics.domain.body_metrics import BodyMetric
from app.modules.community.domain.models import ChallengeParticipant
from app.modules.gamification.domain.user_streak import UserStreak
from app.modules.nutrition.application.goals import protein_goal
from app.modules.nutrition.domain.models import Meal
from app.modules.training.domain.models import ExerciseLog, OutdoorSession, PracticeSession, WorkoutSession
from app.shared.extensions import db
from app.shared.user_timezone import timezone_for
from app.shared.utils.timezone import day_bounds, local_date, today_in


class Requirements:
    """Each kind is measured at most once per check."""

    def __init__(self, user_id):
        self.user_id = user_id
        self._values = {}

    def meets(self, kind, target):
        measure = self._MEASURES.get(kind)
        if measure is None or not target:
            return False
        if kind not in self._values:
            self._values[kind] = measure(self) or 0
        return self._values[kind] >= target

    def _count(self, model, *conditions):
        return db.session.query(func.count()).select_from(model).filter(model.user_id == self.user_id, *conditions).scalar()

    def _workouts(self):
        return (self._count(WorkoutSession, WorkoutSession.status == 'completed')
                + self._count(OutdoorSession) + self._count(PracticeSession))

    def _streak(self, column):
        return db.session.query(column).filter(UserStreak.user_id == self.user_id).scalar()

    def _protein_days(self):
        """Days in a row, up to yesterday or today, with the protein goal reached (looks back 7 days)."""
        goal = protein_goal(self.user_id)
        if not goal:
            return 0
        tz = timezone_for(self.user_id)
        today = today_in(tz)
        start, end = day_bounds(today - timedelta(days=7), today, tz)
        totals = defaultdict(float)
        for at, grams in db.session.query(Meal.consumed_at, Meal.protein_g).filter(
                Meal.user_id == self.user_id, Meal.consumed_at >= start, Meal.consumed_at < end):
            totals[local_date(at, tz)] += grams or 0
        day = today if totals[today] >= goal else today - timedelta(days=1)
        run = 0
        while totals[day] >= goal:
            run, day = run + 1, day - timedelta(days=1)
        return run

    def _kilos_lost(self):
        weights = db.session.query(BodyMetric.weight_kg).filter(BodyMetric.user_id == self.user_id, BodyMetric.weight_kg > 0)
        first = weights.order_by(BodyMetric.recorded_at.asc()).first()
        last = weights.order_by(BodyMetric.recorded_at.desc()).first()
        return round(first[0] - last[0], 2) if first and last else 0

    def _records(self):
        """1 once any exercise was done heavier than in an earlier workout."""
        best = {}
        rows = db.session.query(ExerciseLog.exercise_library_id, func.max(ExerciseLog.weight_used_kg)).join(
            WorkoutSession, WorkoutSession.id == ExerciseLog.workout_session_id).filter(
            ExerciseLog.user_id == self.user_id, ExerciseLog.exercise_library_id.isnot(None),
            ExerciseLog.weight_used_kg > 0, WorkoutSession.status == 'completed',
        ).group_by(ExerciseLog.exercise_library_id, WorkoutSession.id, WorkoutSession.started_at).order_by(WorkoutSession.started_at)
        for exercise, weight in rows:
            if exercise in best and weight > best[exercise]:
                return 1
            best[exercise] = max(best.get(exercise, 0), weight)
        return 0

    _MEASURES = {
        'workout_count': _workouts,
        'streak_days': lambda self: self._streak(UserStreak.longest_workout_streak),
        'meal_count': lambda self: self._count(Meal),
        'nutrition_streak': lambda self: self._streak(UserStreak.longest_nutrition_streak),
        'hydration_streak': lambda self: self._streak(UserStreak.longest_hydration_streak),
        'protein_streak': _protein_days,
        'weight_loss_kg': _kilos_lost,
        'pr_break': _records,
        'challenge_count': lambda self: self._count(ChallengeParticipant, ChallengeParticipant.completed_at.isnot(None)),
    }
