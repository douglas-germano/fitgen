"""Each person's day follows their phone's timezone. Isolated SQLite, frozen clock, no live data."""
import os
os.environ.setdefault('SECRET_KEY', 'isolated-timezone-test')
os.environ.setdefault('JWT_SECRET_KEY', 'isolated-timezone-jwt-secret-32-chars')
os.environ.setdefault('DATABASE_URL', 'sqlite://')
import unittest
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch
from urllib.parse import quote
from uuid import uuid4
from zoneinfo import ZoneInfo

from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token

from app.shared import model_registry  # noqa: F401
from app.shared.extensions import db
from app.shared.user_timezone import init_user_timezone, timezone_for, today_for
from app.shared.utils import timezone as clock_module
from app.shared.utils.timezone import BRT_TZ, day_bounds, iso_app_clock, iso_utc, local_date, now_cuiaba, parse_timezone, to_app_clock
from app.modules.analytics.interface.routes_metrics import metrics_bp
from app.modules.coach.application.coach_context_service import CoachContextService
from app.modules.coach.application.coach_functions import CoachFunctions
from app.modules.communication.application import nudge_agent
from app.modules.community.application import challenges, metrics
from app.modules.community.domain.models import ALL_TABLES, Challenge, ChallengeParticipant, CommunityGroup, GroupMember
from app.modules.community.interface.routes_challenges import challenges_bp
from app.modules.community.interface.routes_groups import groups_bp
from app.modules.community.interface.routes_messages import messages_bp
from app.modules.community.interface.routes_people import people_bp
from app.modules.gamification.application.service import GamificationService
from app.modules.gamification.domain.user_streak import UserStreak
from app.modules.identity.domain.models import User, UserProfile
from app.modules.nutrition.domain.hydration import HydrationLog
from app.modules.nutrition.domain.models import Meal
from app.modules.nutrition.interface.routes_history import nutrition_history_bp
from app.modules.nutrition.interface.routes_hydration import hydration_bp
from app.modules.nutrition.interface.routes_nutrition import nutrition_bp
from app.modules.training.domain.models import OutdoorSession, WorkoutDay, WorkoutPlan, WorkoutSession

MANAUS, BRASILIA, TOKYO, NEW_YORK = 'America/Manaus', 'America/Sao_Paulo', 'Asia/Tokyo', 'America/New_York'


class Clock(unittest.TestCase):
    """Freezes the server's clock; `self.at(...)` sets it from a local time somewhere."""

    def setUp(self):
        test = self

        class Frozen(datetime):
            @classmethod
            def now(cls, tz=None):
                return test.instant.astimezone(tz)
        self.at(MANAUS, 2026, 12, 24, 12)
        p = patch.object(clock_module, 'datetime', Frozen); p.start(); self.addCleanup(p.stop)

    def at(self, zone, *when):
        self.instant = datetime(*when, tzinfo=ZoneInfo(zone))


class TimezoneRules(Clock):
    def test_names_the_phones_send(self):
        self.assertEqual(parse_timezone(MANAUS), ZoneInfo(MANAUS))
        self.assertEqual(parse_timezone('GMT-04:00'), timezone(timedelta(hours=-4)))
        self.assertEqual(parse_timezone('GMT+5:30'), timezone(timedelta(hours=5, minutes=30)))
        for bad in (None, '', 'Brasil', '../../etc/passwd', '/etc/localtime', 'America', 'GMT-99:00', 'x' * 65, 'America/Manaus\n', 5):
            self.assertIsNone(parse_timezone(bad), bad)

    def test_day_bounds_are_the_persons_midnights_on_the_app_clock(self):
        day = date(2026, 12, 24)
        self.assertEqual(day_bounds(day, day, BRT_TZ), (datetime(2026, 12, 24), datetime(2026, 12, 25)))
        self.assertEqual(day_bounds(day, day, ZoneInfo(MANAUS)), (datetime(2026, 12, 24, 1), datetime(2026, 12, 25, 1)))
        self.assertEqual(day_bounds(day, day, ZoneInfo(TOKYO)), (datetime(2026, 12, 23, 12), datetime(2026, 12, 24, 12)))

    def test_daylight_saving_days_have_23_and_25_hours_and_no_gap(self):
        for zone, short, long in ((NEW_YORK, date(2026, 3, 8), date(2026, 11, 1)), ('America/Santiago', date(2026, 9, 6), date(2026, 4, 4))):
            tz = ZoneInfo(zone)
            for day, hours in ((short, 23), (long, 25), (date(2026, 6, 10), 24)):
                start, end = day_bounds(day, day, tz)
                self.assertEqual((end - start).total_seconds() / 3600, hours, (zone, day))
                self.assertEqual(end, day_bounds(day + timedelta(days=1), day + timedelta(days=1), tz)[0])
                self.assertEqual(local_date(start, tz), day)
                self.assertEqual(local_date(end - timedelta(seconds=1), tz), day)
                self.assertEqual(local_date(end, tz), day + timedelta(days=1))

    def test_instants_leave_with_an_offset_and_come_back_the_same(self):
        stored = datetime(2026, 12, 24, 23, 57, 1, 123456)
        self.assertEqual(iso_app_clock(stored), '2026-12-25T02:57:01.123456+00:00')
        self.assertEqual(to_app_clock(datetime.fromisoformat(iso_app_clock(stored))), stored)
        self.assertEqual(iso_utc(stored), '2026-12-24T23:57:01.123456+00:00')
        self.assertIsNone(iso_app_clock(None))


class UserTimezoneTests(Clock):
    def setUp(self):
        super().setUp()
        self.app = Flask(__name__)
        self.app.config.update(SQLALCHEMY_DATABASE_URI='sqlite://', JWT_SECRET_KEY='isolated-timezone-jwt-secret-32-chars',
                               JWT_ACCESS_TOKEN_EXPIRES=False, TESTING=True)
        db.init_app(self.app)
        JWTManager(self.app)
        init_user_timezone(self.app)
        for bp, prefix in ((hydration_bp, '/hydration'), (nutrition_bp, '/nutrition'), (nutrition_history_bp, '/nutrition'), (metrics_bp, '/metrics')):
            self.app.register_blueprint(bp, url_prefix=prefix)
        for bp in (challenges_bp, groups_bp, people_bp, messages_bp):
            self.app.register_blueprint(bp, url_prefix='/community')
        ctx = self.app.app_context(); ctx.push(); self.addCleanup(ctx.pop)
        needed = ['users', 'user_profiles', 'workout_sessions', 'exercise_logs', 'outdoor_sessions', 'practice_sessions', 'meals', 'hydration_logs', 'hydration_goals',
                  'user_streaks', 'achievements', 'user_achievements', 'workout_plans', 'workout_days', 'diet_plans', 'diet_preferences', 'notifications',
                  'body_metrics', 'referral_rewards', 'subscriptions', 'device_tokens', 'notification_preferences']
        db.metadata.create_all(db.engine, tables=[db.metadata.tables[n] for n in needed] + ALL_TABLES)
        self.addCleanup(db.engine.dispose); self.addCleanup(db.session.remove)
        self.client = self.app.test_client()
        self.ana, self.bia = self.person('Ana'), self.person('Bia')

    def person(self, name, zone=None):
        user = User(name=name, email=f'{name}@test.invalid', timezone=zone)
        db.session.add(user); db.session.flush()
        db.session.add(UserProfile(user_id=user.id)); db.session.commit()
        return user

    def call(self, method, path, user=None, zone=None, **kwargs):
        headers = {'Authorization': 'Bearer ' + create_access_token(identity=str((user or self.ana).id))}
        if zone:
            headers['X-Timezone'] = zone
        response = getattr(self.client, method)(path, headers=headers, **kwargs)
        self.assertLess(response.status_code, 300, response.data)
        return response.json

    def drink(self, ml, zone=None, user=None):
        return self.call('post', '/hydration/log', user, zone, json={'amount_ml': ml})

    def water(self, zone=None, user=None, query=''):
        return self.call('get', '/hydration/daily' + query, user, zone)['total_intake_ml']

    def meal(self, user, calories=400):
        db.session.add(Meal(user_id=user.id, name='Prato', meal_type='dinner', calories=calories)); db.session.commit()

    def workout(self, user, seconds=1800):
        now = now_cuiaba()
        plan = WorkoutPlan(user_id=user.id, name='Plano', is_active=False); db.session.add(plan); db.session.flush()
        day = WorkoutDay(workout_plan_id=plan.id, user_id=user.id, name='Treino A', day_of_week='monday'); db.session.add(day); db.session.flush()
        db.session.add(WorkoutSession(user_id=user.id, workout_day_id=day.id, status='completed', started_at=now - timedelta(minutes=30),
                                      completed_at=now, total_duration_seconds=seconds))
        db.session.commit()

    # ---------- the reported bug

    def test_water_does_not_reset_at_23h_in_manaus(self):
        self.at(MANAUS, 2026, 12, 24, 22, 57); self.drink(500, MANAUS)
        self.assertEqual(self.water(MANAUS), 500)
        self.at(MANAUS, 2026, 12, 24, 23, 4); self.drink(300, MANAUS)
        self.assertEqual(self.water(MANAUS), 800)
        self.assertEqual(self.call('get', '/hydration/daily', zone=MANAUS)['date'], '2026-12-24')
        self.at(MANAUS, 2026, 12, 25, 0, 1)
        self.assertEqual(self.water(MANAUS), 0)
        self.assertEqual(self.water(MANAUS, query='?date=2026-12-24'), 800)
        history = {r['date']: r['value'] for r in self.call('get', '/hydration/history', zone=MANAUS)}
        self.assertEqual({d: ml for d, ml in history.items() if ml}, {'2026-12-24': 800})

    # ---------- whose timezone

    def test_old_app_without_the_header_keeps_brasilia(self):
        self.at(BRASILIA, 2026, 12, 24, 23, 57); self.drink(500)
        self.assertEqual(self.water(), 500)
        self.at(BRASILIA, 2026, 12, 25, 0, 4)
        self.assertEqual(self.water(), 0)
        self.assertIsNone(db.session.get(User, self.ana.id).timezone)

    def test_timezone_is_saved_and_used_without_a_request(self):
        before = self.ana.updated_at
        self.water(MANAUS)
        db.session.expire_all()
        self.assertEqual((self.ana.timezone, self.ana.updated_at), (MANAUS, before))
        self.at(BRASILIA, 2026, 12, 25, 0, 30)
        self.assertEqual(today_for(self.ana.id), date(2026, 12, 24))
        self.assertEqual(today_for(self.bia.id), date(2026, 12, 25))
        self.water(TOKYO)  # a trip
        db.session.expire_all()
        self.assertEqual(self.ana.timezone, TOKYO)

    def test_invalid_or_anonymous_header_changes_nothing(self):
        self.water(MANAUS)
        self.water('Marte/Olimpo')
        db.session.expire_all()
        self.assertEqual(self.ana.timezone, MANAUS)
        self.assertEqual(self.client.get('/hydration/daily', headers={'X-Timezone': TOKYO}).status_code, 401)

    def test_header_rules_only_the_person_making_the_request(self):
        self.bia.timezone = TOKYO; db.session.commit()
        token = create_access_token(identity=str(self.ana.id))
        with self.app.test_request_context(headers={'Authorization': f'Bearer {token}', 'X-Timezone': MANAUS}):
            self.assertEqual(timezone_for(self.ana.id), ZoneInfo(MANAUS))
            self.assertEqual(timezone_for(self.bia.id), ZoneInfo(TOKYO))

    def test_other_routes_survive_a_failure_saving_the_timezone(self):
        with patch.object(db.session, 'commit', side_effect=RuntimeError('db')):
            self.assertEqual(self.water(MANAUS), 0)

    # ---------- the rest of the day

    def test_meals_dashboard_coach_and_history_use_the_same_day(self):
        self.at(MANAUS, 2026, 12, 24, 22, 50); self.meal(self.ana, 400); self.drink(500, MANAUS)
        self.at(MANAUS, 2026, 12, 24, 23, 10); self.meal(self.ana, 300)
        daily = self.call('get', '/nutrition/daily', zone=MANAUS)
        self.assertEqual(daily['totals']['calories'], 700)
        self.assertEqual(sorted(m['created_at'] for m in daily['meals']), ['2026-12-25T02:50:00+00:00', '2026-12-25T03:10:00+00:00'])
        rows = self.call('get', '/nutrition/history?period=dia', zone=MANAUS)['data']
        self.assertEqual([(r['date'], r['calories']) for r in rows], [('2026-12-24', 700)])
        dashboard = self.call('get', '/metrics/dashboard', zone=MANAUS)
        self.assertIn('700', str(dashboard)); self.assertIn('500', str(dashboard))
        self.assertEqual(CoachFunctions.get_nutrition_summary(self.ana.id, 1)['totals']['calories'], 700)
        context = CoachContextService.get_user_context(self.ana.id)
        self.assertEqual((context['today'], context['nutrition']['today_calories'], context['nutrition']['today_water']), ('24/12/2026', 700, 500))

    def test_streak_counts_local_days_and_survives_flying_west(self):
        streak = lambda: UserStreak.query.filter_by(user_id=self.ana.id).one().current_workout_streak  # noqa: E731
        self.ana.timezone = MANAUS; db.session.commit()
        self.at(MANAUS, 2026, 12, 23, 23, 30); GamificationService.update_streak(self.ana.id, 'workout')
        self.at(MANAUS, 2026, 12, 24, 8); GamificationService.update_streak(self.ana.id, 'workout')
        self.assertEqual(streak(), 2)
        self.ana.timezone = TOKYO; db.session.commit()
        self.at(TOKYO, 2026, 12, 25, 6); GamificationService.update_streak(self.ana.id, 'workout')
        self.assertEqual(streak(), 3)
        self.ana.timezone = MANAUS; db.session.commit()  # back west: it is still the 24th there
        self.at(MANAUS, 2026, 12, 24, 20); GamificationService.update_streak(self.ana.id, 'workout')
        self.assertEqual(streak(), 3)
        self.at(MANAUS, 2026, 12, 26, 9); GamificationService.update_streak(self.ana.id, 'workout')
        self.assertEqual(streak(), 4)

    # ---------- people in different timezones

    def challenge(self, metric, target, start, end):
        group = CommunityGroup(name='Turma', owner_id=self.ana.id)
        group.members.extend(GroupMember(user_id=u.id, role='member') for u in (self.ana, self.bia))
        db.session.add(group); db.session.flush()
        item = Challenge(group_id=group.id, creator_id=self.ana.id, title='Desafio', metric=metric, target=target, start_date=start, end_date=end)
        item.participants.extend(ChallengeParticipant(user_id=u.id) for u in (self.ana, self.bia))
        db.session.add(item); db.session.commit()
        return item

    def test_challenge_measures_each_participant_on_their_own_calendar(self):
        self.ana.timezone, self.bia.timezone = MANAUS, TOKYO
        item = self.challenge('active_days', 5, date(2026, 12, 24), date(2026, 12, 25))
        self.at(MANAUS, 2026, 12, 24, 23, 30); self.meal(self.ana)
        self.at(MANAUS, 2026, 12, 25, 0, 30); self.meal(self.ana)
        self.at(TOKYO, 2026, 12, 23, 23, 30); self.meal(self.bia)  # before her start
        self.at(TOKYO, 2026, 12, 24, 0, 30); self.meal(self.bia)
        self.at(TOKYO, 2026, 12, 26, 0, 30); self.meal(self.bia)   # after her end, still the 25th in Manaus
        self.at(TOKYO, 2026, 12, 26, 1)
        self.assertEqual(challenges.progress_by_user(item), {self.ana.id: 2, self.bia.id: 1})
        path = f'/community/challenges/{item.id}'
        self.assertEqual(self.call('get', path, self.ana, MANAUS)['status'], 'active')
        self.assertEqual(self.call('get', path, self.bia, TOKYO)['status'], 'ended')
        self.assertEqual(self.call('get', path, self.ana, MANAUS)['end_date'], '2026-12-25')

    def test_hydration_challenge_sums_the_local_day(self):
        self.ana.timezone = MANAUS
        item = self.challenge('hydration_days', 3, date(2026, 12, 20), date(2026, 12, 30))
        for minute in (50, 59):
            self.at(MANAUS, 2026, 12, 24, 22, minute); db.session.add(HydrationLog(user_id=self.ana.id, amount_ml=500))
        self.at(MANAUS, 2026, 12, 24, 23, 30); db.session.add(HydrationLog(user_id=self.ana.id, amount_ml=1500)); db.session.commit()
        self.assertEqual(challenges.progress_by_user(item)[self.ana.id], 1)

    def test_last_minute_workout_completes_the_challenge_in_the_persons_timezone(self):
        self.ana.timezone = MANAUS
        item = self.challenge('workouts', 1, date(2026, 12, 20), date(2026, 12, 24))
        self.at(MANAUS, 2026, 12, 24, 23, 40); self.workout(self.ana)
        with patch('app.modules.community.application.challenges.notify'):
            challenges.refresh_user(self.ana.id)
        self.assertIsNotNone(challenges.participant(item, self.ana.id).completed_at)

    def test_ranking_and_presence_use_each_members_calendar(self):
        self.ana.timezone, self.bia.timezone = MANAUS, TOKYO
        self.at(MANAUS, 2026, 12, 20, 23, 30); self.workout(self.ana)   # Sunday night for Ana, already Monday in Brasília
        self.at(TOKYO, 2026, 12, 21, 7); self.workout(self.bia)         # Monday morning for Bia, still Sunday in Brasília
        db.session.commit()
        with patch('app.modules.community.application.graph.settings_for') as settings:
            settings.return_value.share_workouts = settings.return_value.share_streaks = True
            ranking = {r['user_id']: (r['workouts'], r['active_days']) for r in metrics.weekly_ranking([self.ana.id, self.bia.id], date(2026, 12, 21))}
            self.assertEqual(ranking, {self.bia.id: (1, 1), self.ana.id: (0, 0)})
            self.at(MANAUS, 2026, 12, 20, 23, 50)
            self.assertEqual(metrics.trained_today([self.ana.id, self.bia.id]), 2)
            self.at(MANAUS, 2026, 12, 21, 0, 10)
            self.assertEqual(metrics.trained_today([self.ana.id, self.bia.id]), 1)

    # ---------- reminders

    def test_reminders_are_planned_in_the_persons_day(self):
        self.ana.timezone = MANAUS; db.session.commit()
        self.at(MANAUS, 2026, 12, 24, 23, 10)
        db.session.add(HydrationLog(user_id=self.ana.id, amount_ml=700))
        db.session.add(OutdoorSession(id=uuid4(), user_id=self.ana.id, activity_type='run', distance_meters=1000, duration_seconds=600, route=[],
                                      started_at=datetime(2026, 12, 25, 3, 0), completed_at=datetime(2026, 12, 25, 3, 10)))
        self.meal(self.ana)
        state = nudge_agent.build_state(self.ana)
        self.assertEqual((state.now.date(), state.now.hour), (date(2026, 12, 24), 23))
        self.assertEqual((state.water_ml, state.meals_today, state.trained_today, state.week_done), (700, 1, True, 1))
        self.at(MANAUS, 2026, 12, 25, 0, 5)
        state = nudge_agent.build_state(self.ana)
        self.assertEqual((state.water_ml, state.meals_today, state.trained_today, state.week_done), (0, 0, False, 1))
        nudge = nudge_agent.plan_nudges(state, nudge_agent.Prefs())[0].to_dict()
        self.assertTrue(nudge['fire_at'].endswith('-04:00'), nudge)

    def test_push_goes_out_at_each_persons_local_time_and_only_once(self):
        from app.modules.communication.domain.device_token import DeviceToken
        self.ana.timezone = MANAUS
        for user in (self.ana, self.bia):
            db.session.add(DeviceToken(user_id=str(user.id), token=user.name, platform='android', is_active=True))
        db.session.commit()
        pushed = []
        with patch.dict(os.environ, {'NUDGE_PUSH_ENABLED': '1', 'NUDGE_AI_COPY_ENABLED': '0'}), \
                patch('app.modules.communication.application.push_service.ready_platforms', return_value={'android'}), \
                patch('app.modules.communication.application.fcm_service.FCMService.send',
                      side_effect=lambda token, title, body, data=None, **k: pushed.append((token, data['otto_key'])) or {'success': True}):
            self.at(BRASILIA, 2026, 12, 7, 10, 5); nudge_agent.tick()
            self.assertEqual(pushed, [('Bia', 'water-10')])
            self.at(MANAUS, 2026, 12, 7, 10, 5); nudge_agent.tick(); nudge_agent.tick()
            self.assertEqual(pushed, [('Bia', 'water-10'), ('Ana', 'water-10')])

    # ---------- messages

    def test_message_cursor_round_trips(self):
        from app.modules.community.domain.models import DirectMessage, DirectThread
        a, b = sorted((self.ana.id, self.bia.id), key=str)
        with patch('app.modules.community.interface.routes_messages.notify', create=True):
            thread = DirectThread(user_a=a, user_b=b); db.session.add(thread); db.session.flush()
            for text in ('um', 'dois'):
                self.instant += timedelta(microseconds=7)
                db.session.add(DirectMessage(thread_id=thread.id, sender_id=self.bia.id, text=text, created_at=now_cuiaba()))
            db.session.commit()
            path = f'/community/messages/threads/{thread.id}/messages'
            first, second = self.call('get', path, zone=MANAUS)['messages']
            after = self.call('get', f"{path}?after={quote(first['created_at'])}", zone=MANAUS)['messages']
            self.assertEqual([m['id'] for m in after], [second['id']])
            self.assertEqual(self.call('get', f"{path}?after={quote(second['created_at'])}", zone=MANAUS)['messages'], [])


if __name__ == '__main__':
    unittest.main()
