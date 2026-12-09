"""Otto's notification agent: which notifications it plans for a given day, and when."""
import os
os.environ.setdefault('SECRET_KEY', 'isolated-test-secret-key')
os.environ.setdefault('JWT_SECRET_KEY', 'isolated-test-jwt-secret-key-32-chars')
os.environ.setdefault('DATABASE_URL', 'sqlite://')
import unittest
from datetime import datetime

from app.modules.communication.application.nudge_agent import (
    DayState, Nudge, Prefs, learned_minutes, plan_nudges, render,
)

MONDAY_9 = datetime(2026, 12, 7, 9, 0)   # a Monday
SUNDAY_9 = datetime(2026, 12, 13, 9, 0)


def keys(nudges):
    return [n.key for n in nudges]


class WorkoutRules(unittest.TestCase):
    def test_plan_day_at_learned_time(self):
        s = DayState(now=MONDAY_9, plan_day="Peito e tríceps", learned_workout_minutes=7 * 60 + 30 + 600)  # 17:30
        n = next(n for n in plan_nudges(s, Prefs()) if n.key == "workout")
        self.assertEqual((n.fire_at.hour, n.fire_at.minute), (17, 30))
        self.assertIn("costuma treinar", n.reason)

    def test_fixed_time_wins_over_learned(self):
        s = DayState(now=MONDAY_9.replace(hour=7), plan_day="Costas", learned_workout_minutes=17 * 60)
        n = next(n for n in plan_nudges(s, Prefs(workout_minutes=6 * 60 + 45 + 60)) if n.key == "workout")
        self.assertEqual((n.fire_at.hour, n.fire_at.minute), (7, 45))

    def test_no_workout_reminder_once_trained_or_on_rest_days(self):
        self.assertNotIn("workout", keys(plan_nudges(DayState(now=MONDAY_9, plan_day="Pernas", trained_today=True), Prefs())))
        self.assertNotIn("workout", keys(plan_nudges(DayState(now=MONDAY_9, plan_day=None), Prefs())))
        self.assertNotIn("workout", keys(plan_nudges(DayState(now=MONDAY_9, plan_day="Pernas", session_active=True), Prefs())))

    def test_streak_at_risk_replaces_late_reminder(self):
        out = keys(plan_nudges(DayState(now=MONDAY_9, plan_day="Pernas", streak=4), Prefs()))
        self.assertIn("streak", out)
        self.assertNotIn("workout-late", out)
        out = keys(plan_nudges(DayState(now=MONDAY_9, plan_day="Pernas", streak=0), Prefs()))
        self.assertIn("workout-late", out)

    def test_past_times_are_not_planned(self):
        s = DayState(now=datetime(2026, 12, 7, 19, 0), plan_day="Pernas")
        self.assertNotIn("workout", keys(plan_nudges(s, Prefs())))  # 18:00 already passed


class WaterRules(unittest.TestCase):
    def test_behind_pace_gets_reminders_on_pace_gets_none(self):
        behind = plan_nudges(DayState(now=MONDAY_9, water_ml=0, water_goal_ml=2500), Prefs(nutrition=False))
        self.assertTrue(any(n.kind == "water" for n in behind))
        self.assertLessEqual(sum(n.kind == "water" for n in behind), 3)
        done = plan_nudges(DayState(now=MONDAY_9, water_ml=2500, water_goal_ml=2500), Prefs(nutrition=False))
        self.assertFalse(any(n.kind == "water" for n in done))

    def test_drinking_moves_the_first_reminder_later(self):
        early = [n for n in plan_nudges(DayState(now=MONDAY_9, water_ml=0), Prefs(nutrition=False)) if n.kind == "water"]
        later = [n for n in plan_nudges(DayState(now=MONDAY_9, water_ml=1200), Prefs(nutrition=False)) if n.kind == "water"]
        self.assertLess(early[0].fire_at, later[0].fire_at)


class FoodAndSummary(unittest.TestCase):
    def test_lunch_and_dinner_when_nothing_logged(self):
        out = keys(plan_nudges(DayState(now=MONDAY_9, water_ml=5000), Prefs()))
        self.assertIn("lunch", out)
        self.assertIn("dinner", out)

    def test_protein_short_at_night(self):
        s = DayState(now=MONDAY_9, water_ml=5000, meals_today=3, protein=40, protein_goal=150)
        n = next(n for n in plan_nudges(s, Prefs()) if n.key == "protein")
        self.assertEqual(n.values["proteina_restante"], "110 g")

    def test_sunday_summary(self):
        s = DayState(now=SUNDAY_9, water_ml=5000, meals_today=3, week_done=3, week_planned=4)
        self.assertIn("summary", keys(plan_nudges(s, Prefs())))


class PreferencesAndLimits(unittest.TestCase):
    def test_disabled_or_type_off(self):
        s = DayState(now=MONDAY_9, plan_day="Pernas")
        self.assertEqual(plan_nudges(s, Prefs(enabled=False)), [])
        self.assertFalse(any(n.kind == "water" for n in plan_nudges(s, Prefs(water=False))))

    def test_quiet_hours_drop_notifications(self):
        s = DayState(now=MONDAY_9, plan_day="Pernas")
        out = plan_nudges(s, Prefs(quiet_start=19 * 60, quiet_end=7 * 60))
        self.assertTrue(all(n.fire_at.hour < 19 for n in out))

    def test_cap_and_spacing(self):
        s = DayState(now=datetime(2026, 12, 7, 7, 30), plan_day="Pernas", streak=3)
        out = plan_nudges(s, Prefs())
        self.assertLessEqual(len(out), 6)
        for a, b in zip(out, out[1:]):
            self.assertGreaterEqual((b.fire_at - a.fire_at).total_seconds(), 45 * 60)


class Copy(unittest.TestCase):
    def test_templates_fill_values(self):
        n = render(Nudge(key="water-12", kind="water", voice="water", fire_at=MONDAY_9, reason="",
                         values={"agua_restante": "1,2 L"}), DayState(now=MONDAY_9, first_name="Ana"), None)
        self.assertIn("1,2 L", n.body)

    def test_ai_copy_with_unknown_placeholder_falls_back(self):
        voice = {"water": {"title": "Água {hack}", "body": "x"}}
        n = render(Nudge(key="water-12", kind="water", voice="water", fire_at=MONDAY_9, reason="",
                         values={"agua_restante": "500 ml"}), DayState(now=MONDAY_9), voice)
        self.assertEqual(n.title, "Um copo agora?")

    def test_ai_copy_used_when_valid(self):
        voice = {"workout": {"title": "Bora, {nome}!", "body": "{treino} hoje."}}
        n = render(Nudge(key="workout", kind="workout", voice="workout", fire_at=MONDAY_9, reason="",
                         values={"treino": "Pernas"}), DayState(now=MONDAY_9, first_name="Ana"), voice)
        self.assertEqual((n.title, n.body), ("Bora, Ana!", "Pernas hoje."))

    def test_empty_name_leaves_no_dangling_comma(self):
        n = render(Nudge(key="workout", kind="workout", voice="workout", fire_at=MONDAY_9, reason="",
                         values={"treino": "Pernas"}), DayState(now=MONDAY_9), None)
        self.assertEqual(n.title, "Hora do treino")


class Learning(unittest.TestCase):
    def test_median_to_quarter_hour(self):
        starts = [datetime(2026, 12, d, 18, m) for d, m in ((1, 10), (2, 20), (3, 5), (4, 40))]
        self.assertEqual(learned_minutes(starts), 18 * 60 + 15)
        self.assertIsNone(learned_minutes(starts[:2]))




class AgentAPITests(unittest.TestCase):
    def test_opt_in_and_replan_after_hydration(self):
        from importlib import import_module
        from unittest.mock import patch

        from alembic.operations import Operations
        from alembic.runtime.migration import MigrationContext

        import sqlalchemy as sa
        from flask import Flask
        from flask_jwt_extended import JWTManager, create_access_token

        from app.modules.communication.interface.routes_notifications import notifications_bp
        from app.modules.identity.domain.models import User
        from app.modules.nutrition.domain.hydration import HydrationLog
        from app.shared import model_registry  # noqa: F401
        from app.shared.extensions import db

        api = Flask(__name__)
        api.config.update(SQLALCHEMY_DATABASE_URI="sqlite://",
                          JWT_SECRET_KEY="isolated-nudge-api-secret-key-32", TESTING=True)
        db.init_app(api)
        JWTManager(api)
        api.register_blueprint(notifications_bp, url_prefix="/notifications")
        with api.app_context(), patch("app.shared.utils.timezone.now_cuiaba", return_value=MONDAY_9), \
                patch.dict(os.environ, {"NUDGE_PUSH_ENABLED": "0", "NUDGE_AI_COPY_ENABLED": "0"}):
            self.addCleanup(db.engine.dispose)
            tables = ["users", "workout_plans", "workout_days",
                      "workout_sessions", "outdoor_sessions", "hydration_goals", "hydration_logs",
                      "meals", "diet_plans", "user_streaks", "subscriptions"]
            db.metadata.create_all(db.engine, tables=[db.metadata.tables[name] for name in tables])
            with db.engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
                import_module("migrations.versions.0006_notification_agent").upgrade()
            # A user who had the old default (off) is switched on by 0007.
            old = User(name="Antigo", email="old@test.invalid")
            db.session.add(old)
            db.session.commit()
            with db.engine.begin() as connection:
                connection.execute(sa.text("INSERT INTO notification_preferences (user_id) VALUES (:u)"), {"u": old.id.hex})
            with db.engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
                import_module("migrations.versions.0007_otto_reminders_default_on").upgrade()
            with db.engine.connect() as connection:
                self.assertEqual(connection.execute(sa.text("SELECT enabled FROM notification_preferences")).scalar(), 1)
            user = User(name="Teste", email="nudge@test.invalid")
            db.session.add(user)
            db.session.commit()
            client = api.test_client()
            headers = {"Authorization": "Bearer " + create_access_token(identity=str(user.id))}

            path = "/notifications/agent"
            self.assertEqual(client.get(path).status_code, 401)
            default = client.get(path, headers=headers)
            self.assertEqual(default.status_code, 200)
            # On by default, before the user ever opens the settings.
            self.assertTrue(default.json["preferences"]["enabled"])
            self.assertTrue(default.json["nudges"])

            off = client.put(path + "/preferences", headers=headers, json={"enabled": False})
            self.assertFalse(off.json["enabled"])
            self.assertEqual(client.get(path, headers=headers).json["nudges"], [])

            saved = client.put(path + "/preferences", headers=headers,
                               json={"enabled": True, "workout_minutes": None})
            self.assertEqual(saved.status_code, 200)
            plan = client.get(path, headers=headers).json
            self.assertEqual(plan["delivery"], "local")
            self.assertTrue(any(notice["kind"] == "water" for notice in plan["nudges"]))

            db.session.add(HydrationLog(user_id=user.id, amount_ml=2500, logged_at=MONDAY_9))
            db.session.commit()
            plan = client.get(path, headers=headers).json
            self.assertFalse(any(notice["kind"] == "water" for notice in plan["nudges"]))


if __name__ == '__main__':
    unittest.main()
