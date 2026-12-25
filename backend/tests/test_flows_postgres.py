"""The main journeys against a real Postgres, with the whole app.

Needs a throwaway database: TEST_DATABASE_URL=postgresql+psycopg2://… (its host must be local). Skipped otherwise.
"""
import os
import unittest
import uuid
from datetime import timedelta
from unittest.mock import patch

URL = os.environ.get('TEST_DATABASE_URL', '')
LOCAL = '@127.0.0.1' in URL or '@localhost' in URL


@unittest.skipUnless(LOCAL, 'TEST_DATABASE_URL not set to a local throwaway database')
class FlowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ.update(DATABASE_URL=URL, JWT_SECRET_KEY='isolated-jwt-secret-with-32-characters', SECRET_KEY='isolated',
                          OPENROUTER_API_KEY='', SENTRY_DSN='', REDIS_URL='', COMMUNITY_MODERATION_ENABLED='false')
        from wsgi import app
        from app.shared.extensions import db, limiter
        limiter.enabled = False
        app.testing = True
        cls.app, cls.db = app, db
        with app.app_context():
            db.create_all()

    def setUp(self):
        ctx = self.app.app_context(); ctx.push(); self.addCleanup(ctx.pop)
        self.addCleanup(self.db.session.remove)
        self.http = self.app.test_client()
        self.user, self.headers = self.person()

    def person(self, **extra):
        from flask_jwt_extended import create_access_token
        from werkzeug.security import generate_password_hash
        from app.modules.identity.domain.models import User, UserProfile
        user = User(name='Pessoa Teste', email=f'{uuid.uuid4().hex}@test.invalid', password_hash=generate_password_hash('Senha1234'),
                    onboarding_completed=True, **extra)
        self.db.session.add(user); self.db.session.flush()
        self.db.session.add(UserProfile(user_id=user.id, current_weight_kg=80, height_cm=175, age=30, xp=0, gender='male'))
        self.db.session.commit()
        return user, {'Authorization': 'Bearer ' + create_access_token(identity=str(user.id))}

    def call(self, method, path, status=200, headers=None, **kwargs):
        from flask import g
        g.pop('session_checks', None)
        response = getattr(self.http, method)('/api' + path, headers=headers or self.headers, **kwargs)
        self.db.session.expire_all()
        self.assertEqual(response.status_code, status, response.get_data(as_text=True)[:400])
        return response.get_json(silent=True)

    def workout(self):
        from app.modules.training.domain.exercise_library import ExerciseLibrary
        lib = ExerciseLibrary.query.first() or ExerciseLibrary(name='Supino', category='strength', difficulty_level='beginner', is_active=True)
        self.db.session.add(lib); self.db.session.commit()
        plan = self.call('post', '/workouts', 201, json={'name': 'Minha ficha', 'days': [{'name': 'A', 'day_of_week': 'monday'}]})
        self.plan_id = plan.get('id') or plan['plan_id']
        self.day_id = self.call('get', f'/workouts/{self.plan_id}')['days'][0]['id']
        self.call('post', f'/workouts/day/{self.day_id}/exercises', 201,
                  json={'name': lib.name, 'exercise_library_id': str(lib.id), 'sets': 3, 'reps': '10'})
        self.exercise_id = self.call('get', f'/workouts/{self.plan_id}')['days'][0]['exercises'][0]['id']

    def start(self):
        return self.call('post', '/exercises/sessions/start', 201, json={'workout_day_id': self.day_id})['session_id']

    def log(self, sid, status=201, **extra):
        return self.call('post', f'/exercises/sessions/{sid}/log-set', status, json={
            'exercise_id': self.exercise_id, 'set_number': 1, 'reps_done': 10, 'weight_used_kg': 40, **extra})

    def test_workout_without_sets_is_not_a_workout(self):
        self.workout()
        self.assertFalse(self.call('put', f'/exercises/sessions/{self.start()}/finish', json={})['saved'])
        self.assertEqual(self.call('get', '/exercises/history'), [])

    def test_workout_with_sets_counts_once(self):
        from app.modules.identity.domain.models import UserProfile
        self.workout(); sid = self.start()
        self.log(sid); self.log(sid, 200, weight_used_kg=45)
        self.log(sid, 400, set_number=9); self.log(sid, 400, reps_done=5000)
        self.assertTrue(self.call('put', f'/exercises/sessions/{sid}/finish', json={})['saved'])
        xp = UserProfile.query.filter_by(user_id=self.user.id).one().xp
        self.assertGreater(xp, 0)
        self.call('put', f'/exercises/sessions/{sid}/finish', json={})
        self.assertEqual(UserProfile.query.filter_by(user_id=self.user.id).one().xp, xp)
        self.assertEqual(len(self.call('get', '/exercises/history')), 1)

    def test_forgotten_workout_ends_after_the_last_set(self):
        from app.modules.training.domain.models import WorkoutSession
        self.workout(); sid = self.start(); self.log(sid)
        session = self.db.session.get(WorkoutSession, uuid.UUID(sid))
        session.started_at -= timedelta(hours=11)
        for item in session.logs:
            item.created_at -= timedelta(hours=10)
        self.db.session.commit()
        self.call('put', f'/exercises/sessions/{sid}/finish', json={})
        self.assertAlmostEqual(self.db.session.get(WorkoutSession, uuid.UUID(sid)).total_duration_seconds, 65 * 60, delta=90)

    def test_removed_exercise_keeps_its_history(self):
        self.workout(); sid = self.start(); self.log(sid)
        self.call('put', f'/exercises/sessions/{sid}/finish', json={})
        self.call('delete', f'/workouts/exercises/{self.exercise_id}')
        self.assertEqual(self.call('get', f'/workouts/{self.plan_id}')['days'][0]['exercises'], [])
        self.assertEqual(self.call('get', f'/exercises/sessions/{sid}')['total_sets'], 1)

    def test_water_can_be_undone(self):
        self.call('post', '/hydration/log', 201, json={'amount_ml': 250})
        self.assertEqual(self.call('post', '/hydration/log', 201, json={'amount_ml': 300})['total_intake_ml'], 550)
        self.assertEqual(self.call('delete', '/hydration/log/last')['total_intake_ml'], 250)
        self.call('post', '/hydration/log', 400, json={'amount_ml': 'muita'})

    def test_profile_refuses_absurd_numbers_and_records_weight(self):
        self.call('put', '/profile/me', 400, json={'height_cm': 9000})
        self.call('put', '/profile/me', json={'current_weight_kg': 78.5})
        from app.shared.model_registry import BodyMetric
        self.assertEqual(BodyMetric.query.filter_by(user_id=self.user.id).one().weight_kg, 78.5)

    def test_account_can_be_deleted_in_the_app(self):
        from app.modules.identity.domain.models import User
        uid = self.user.id
        self.workout(); self.log(self.start())
        self.call('delete', '/profile/me', 403, json={'password': 'errada'})
        self.call('delete', '/profile/me', 204, json={'password': 'Senha1234'})
        self.assertIsNone(self.db.session.get(User, uid))

    def test_month_challenges_exist_without_a_command(self):
        titles = [c['id'] for c in self.call('get', '/community/challenges?scope=public')]
        self.assertTrue(titles)
        self.assertEqual(titles, [c['id'] for c in self.call('get', '/community/challenges?scope=public')])

    def test_otto_failure_is_not_saved_as_an_answer(self):
        from app.modules.identity.domain.models import User
        user = self.db.session.get(User, self.user.id); user.subscription_status = 'active'
        from datetime import datetime
        user.subscription_expires_at = datetime.utcnow() + timedelta(days=30); self.db.session.commit()
        with patch('app.modules.coach.infrastructure.ai_service.AIService.generate_with_functions', side_effect=RuntimeError('down')):
            self.call('post', '/chat', 503, json={'message': 'Oi'})
        self.assertFalse([m for m in self.call('get', '/chat/history') if m.get('role') != 'user'])

    def test_reports_reach_the_admin_panel(self):
        _, author = self.person()
        _, admin = self.person(role='admin')
        post = self.call('post', '/community/posts', 201, headers=author, json={'text': 'Compre já', 'audience': 'public'})
        self.call('post', '/community/reports', 201, json={'target_type': 'activity', 'target_id': post['id'], 'reason': 'Spam'})
        self.call('get', '/admin/reports', 403)
        item = next(i for i in self.call('get', '/admin/reports?per_page=100', headers=admin)['items'] if i['target_id'] == post['id'])
        self.assertEqual((item['text'], item['reports'][0]['reason'], item['content_status']), ('Compre já', 'Spam', 'visible'))
        self.call('put', f"/admin/reports/activity/{uuid.uuid4()}", 404, headers=admin, json={'action': 'hide'})
        self.call('put', f"/admin/reports/activity/{post['id']}", headers=admin, json={'action': 'hide'})
        self.assertFalse([i for i in self.call('get', '/admin/reports?per_page=100', headers=admin)['items'] if i['target_id'] == post['id']])

    def test_recent_meals_are_different_and_only_mine(self):
        for name in ('Ovos', 'ovos ', 'Arroz e feijão'):
            self.call('post', '/nutrition/log', 201, json={'name': name, 'meal_type': 'lunch', 'calories': 300, 'protein_g': 20, 'carbs_g': 30, 'fats_g': 10})
        self.assertEqual(sorted(m['name'].strip().lower() for m in self.call('get', '/nutrition/recent')), ['arroz e feijão', 'ovos'])
        _, other = self.person()
        self.assertEqual(self.call('get', '/nutrition/recent', headers=other), [])


if __name__ == '__main__':
    unittest.main()
