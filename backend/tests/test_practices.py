"""Guided sessions: which ones enter the week, and the private, retry-safe history they are saved to."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token
from sqlalchemy import insert

from app.modules.identity.domain.models import User
from app.modules.training.application.practices import MAX_PRACTICE_DAYS, SESSION_NAMES, practices_for_week, suggested_practices
from app.modules.training.domain.models import PracticeSession
from app.modules.training.interface import routes_practices
from app.shared import model_registry  # noqa: F401 - registers user relationships
from app.shared.extensions import db


class WeekTests(unittest.TestCase):
    def test_only_on_free_days_and_never_more_than_three(self):
        for days in (['monday'], ['monday', 'wednesday', 'friday'], ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']):
            week = practices_for_week({'practices': ['yoga']}, days)
            self.assertFalse(set(week) & set(days))
            self.assertEqual(len(week), min(MAX_PRACTICE_DAYS, 7 - len(days)))
            self.assertLessEqual(set(week.values()), set(SESSION_NAMES))
        self.assertEqual(practices_for_week({}, []), {})
        self.assertEqual(practices_for_week(None, ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']), {})

    def test_follows_the_answers(self):
        self.assertEqual(suggested_practices({'practices': ['yoga', 'pilates', 'meditation']}), ['yoga', 'pilates', 'meditar'])
        self.assertEqual(suggested_practices({'practices': ['pilates'], 'injuries': 'lombar'})[0], 'postura')
        self.assertEqual(suggested_practices({'practices': [], 'stress': 'high', 'sleep': 'poor'}), ['yoganoite', 'meditar'])
        self.assertEqual(suggested_practices({'practices': []}), ['mobilidade', 'alongamento'])
        self.assertEqual(suggested_practices(None), ['yoga', 'mobilidade'])  # signed up before these questions


class PracticeApiTests(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        app.config.update(SQLALCHEMY_DATABASE_URI='sqlite://', JWT_SECRET_KEY='isolated-test-jwt-secret-key-32-chars')
        db.init_app(app)
        JWTManager(app)
        app.register_blueprint(routes_practices.practices_bp, url_prefix='/practices')
        self.context = app.app_context()
        self.context.push()
        self.addCleanup(self.context.pop)
        tables = [User.__table__, PracticeSession.__table__]
        db.metadata.create_all(db.engine, tables=tables)
        self.addCleanup(db.metadata.drop_all, db.engine, tables=tables)
        self.owner, self.other = uuid4(), uuid4()
        for user_id in (self.owner, self.other):
            db.session.execute(insert(User).values(id=user_id, email=f'{user_id}@example.test', name='Pessoa', password_hash='unused'))
        db.session.commit()
        self.client = app.test_client()
        self.url = f'/practices/{uuid4()}'
        patcher = patch.object(routes_practices.GamificationService, 'update_streak')
        self.streak = patcher.start()
        self.addCleanup(patcher.stop)

    def headers(self, user_id):
        return {'Authorization': 'Bearer ' + create_access_token(identity=str(user_id))}

    def payload(self, seconds=600, ago=timedelta(), **changes):
        end = datetime.now(timezone.utc) - ago
        return {'owner_id': str(self.owner), 'session_key': 'yoga', 'duration_seconds': seconds,
                'started_at': (end - timedelta(seconds=seconds)).isoformat(), 'completed_at': end.isoformat(), **changes}

    def put(self, body, user=None, url=None):
        return self.client.put(url or self.url, json=body, headers=self.headers(user or self.owner))

    def test_saves_once_and_keeps_it_private(self):
        self.assertEqual(self.client.put(self.url, json=self.payload()).status_code, 401)
        first = self.put(self.payload())
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json['workout_name'], 'Yoga fluxo')
        self.assertEqual(self.put(self.payload(seconds=900)).json, first.json)
        self.streak.assert_called_once_with(self.owner, 'workout')
        self.assertEqual([s['id'] for s in self.client.get('/practices', headers=self.headers(self.owner)).json], [first.json['id']])
        self.assertEqual(self.client.get('/practices', headers=self.headers(self.other)).json, [])
        self.assertEqual(self.put(self.payload(), user=self.other).status_code, 403)

    def test_short_or_old_sessions_do_not_feed_the_streak(self):
        self.assertEqual(self.put(self.payload(seconds=60)).status_code, 200)
        self.assertEqual(self.put(self.payload(ago=timedelta(days=2)), url=f'/practices/{uuid4()}').status_code, 200)
        self.streak.assert_not_called()

    def test_a_streak_failure_never_loses_the_session(self):
        self.streak.side_effect = RuntimeError('down')
        self.assertEqual(self.put(self.payload()).status_code, 200)
        self.assertEqual(PracticeSession.query.count(), 1)

    def test_rejects_invalid_data(self):
        now = datetime.now(timezone.utc)
        for change in ({'session_key': 'boxe'}, {'session_key': None}, {'duration_seconds': 0}, {'duration_seconds': True},
                       {'duration_seconds': 7201}, {'started_at': now.isoformat()}, {'completed_at': '2026-01-01T10:00:00'},
                       {'completed_at': (now + timedelta(days=1)).isoformat()}):
            with self.subTest(change=change):
                self.assertEqual(self.put(self.payload(**change)).status_code, 400)
        self.assertEqual(self.put([]).status_code, 400)
        self.assertEqual(PracticeSession.query.count(), 0)


if __name__ == '__main__':
    unittest.main()
