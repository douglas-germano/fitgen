"""Exercise library: catalog integrity, idempotent seed and the app-facing routes (in-memory SQLite)."""
import os
os.environ.setdefault('SECRET_KEY', 'isolated-test-secret-key')
os.environ.setdefault('JWT_SECRET_KEY', 'isolated-test-jwt-secret-key-32-chars')
os.environ.setdefault('DATABASE_URL', 'sqlite://')
import unittest
from unittest.mock import patch
from uuid import uuid4
from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token
from app.shared.extensions import db
from app.modules.training.data import exercise_catalog as catalog
from app.modules.training.domain.exercise_library import ExerciseLibrary
from app.modules.identity.domain.models import User
from app.modules.training.domain.models import Exercise, ExerciseLog, WorkoutDay, WorkoutPlan, WorkoutSession
from app.shared import model_registry  # noqa: F401  (maps every model so relationships resolve)
from app.modules.training.application.exercise_library_seed import seed_exercise_library
from app.modules.training.application.exercise_animations import ANIMATIONS
from app.modules.training.interface import routes_exercises, routes_workouts


class ExerciseLibraryTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config.update(SQLALCHEMY_DATABASE_URI='sqlite://', JWT_SECRET_KEY=os.environ['JWT_SECRET_KEY'])
        db.init_app(self.app)
        JWTManager(self.app)
        self.app.register_blueprint(routes_exercises.exercises_bp, url_prefix='/exercises')
        self.app.register_blueprint(routes_workouts.workouts_bp, url_prefix='/workouts')
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.tables = [model.__table__ for model in (User, ExerciseLibrary, WorkoutPlan, WorkoutDay, Exercise, WorkoutSession, ExerciseLog)]
        db.metadata.create_all(db.engine, tables=[*self.tables, db.metadata.tables["referral_rewards"]])
        self.headers = {'Authorization': 'Bearer ' + create_access_token(identity=str(uuid4()))}
        self.client = self.app.test_client()

    def tearDown(self):
        db.session.remove()
        db.metadata.drop_all(db.engine, tables=self.tables)
        self.ctx.pop()

    def test_catalog_is_valid(self):
        self.assertGreaterEqual(catalog.validate(), 100)
        self.assertEqual(set(ANIMATIONS), {exercise['name'] for exercise in catalog.FITGEN_EXERCISES})
        self.assertEqual(len(set(ANIMATIONS.values())), len(ANIMATIONS))

    def test_movekit_data_is_merged(self):
        by_name = {item['name']: item for item in catalog.EXERCISES}
        self.assertGreater(len(catalog.EXERCISES), 700)
        # A FitGen original keeps its own text and gains MoveKit's data.
        bench = by_name['Supino Reto com Barra']
        self.assertEqual(bench['movekit_slug'], 'barbell-bench-press')
        self.assertEqual(bench['muscle_groups'][0], 'chest')
        self.assertTrue(bench['met'] and bench['mechanic'] == 'compound' and bench['featured'])
        self.assertIn('Barbell Bench Press', bench['aliases'])
        # A FitGen original with no MoveKit twin is filled by hand.
        self.assertIsNone(by_name['Roda Abdominal']['movekit_slug'])
        self.assertTrue(by_name['Roda Abdominal']['met'])
        # A new MoveKit exercise, written in FitGen's words and vocabulary.
        straps = [item for item in catalog.EXERCISES if 'suspension_straps' in item['equipment_needed']]
        self.assertGreater(len(straps), 40)
        row = next(item for item in catalog.EXERCISES if item['movekit_slug'] == 'suspension-row')
        self.assertEqual(row['muscle_groups'][0], 'upper_back')
        self.assertTrue(row['instructions'] and row['tips'] and row['common_mistakes'] and row['description'])
        # Only part of the library goes to the AI plan generator.
        featured = sum(1 for item in catalog.EXERCISES if item['featured'])
        self.assertTrue(len(catalog.FITGEN_EXERCISES) <= featured < 300)
        # Watermarked preview URLs never enter the catalog.
        self.assertFalse(any('previews.movekit.com' in str(item) for item in catalog.EXERCISES))

    def test_seed_matches_by_movekit_slug_after_a_rename(self):
        seed_exercise_library()
        row = ExerciseLibrary.query.filter_by(movekit_slug='suspension-row').one()
        row.name = 'Renomeado no admin'
        row.met = None
        db.session.commit()
        created, _ = seed_exercise_library()
        self.assertEqual(created, 0)  # found by slug: no duplicate under the catalog name
        self.assertEqual(row.name, 'Renomeado no admin')
        self.assertIsNotNone(row.met)  # MoveKit data always follows the catalog

    def test_seed_is_idempotent_and_keeps_admin_edits(self):
        self.assertEqual(seed_exercise_library(), (len(catalog.EXERCISES), 0))
        row = ExerciseLibrary.query.filter_by(name='Prancha Frontal').one()
        row.description = 'Editado no admin'
        row.tips = None
        db.session.commit()
        self.assertEqual(seed_exercise_library(), (0, 1))  # only the emptied field is refilled
        self.assertEqual(row.description, 'Editado no admin')
        self.assertTrue(row.tips)
        seed_exercise_library(overwrite=True)
        self.assertNotEqual(row.description, 'Editado no admin')

    def test_library_routes(self):
        self.assertEqual(self.client.get('/exercises/library').status_code, 401)
        seed_exercise_library()
        hidden = ExerciseLibrary.query.filter_by(name='Burpee').one()
        hidden.is_active = False
        db.session.commit()
        items = self.client.get('/exercises/library', headers=self.headers).get_json()
        zipped = self.client.get('/exercises/library', headers={**self.headers, 'Accept-Encoding': 'gzip, deflate'})
        self.assertEqual(zipped.headers['Content-Encoding'], 'gzip')
        import gzip, json
        self.assertEqual(json.loads(gzip.decompress(zipped.data)), items)
        self.assertEqual(len(items), len(catalog.EXERCISES) - 1)
        plank = next(i for i in items if i['name'] == 'Prancha Frontal')
        self.assertEqual(plank['muscle_groups'][0], 'abs')
        self.assertGreater(len(plank['instructions']), 1)  # stored per line, served as a list
        self.assertTrue(plank['met'])
        self.assertIsInstance(plank['aliases'], list)
        detail = self.client.get(f"/exercises/library/{plank['id']}", headers=self.headers)
        self.assertEqual(detail.get_json()['name'], 'Prancha Frontal')
        self.assertEqual(detail.get_json()['animation_url'], plank['animation_url'])
        self.assertEqual(self.client.get(f'/exercises/library/{hidden.id}', headers=self.headers).status_code, 404)

    def test_animation_is_served_only_for_active_catalog_entries(self):
        seed_exercise_library()
        plank = ExerciseLibrary.query.filter_by(name='Prancha Frontal').one()
        animation_path = f'/exercises/library/animations/{ANIMATIONS[plank.name]}'
        with patch.object(routes_exercises.storage, 'signed_url', return_value='https://media.example/file.gif') as sign:
            result = self.client.get(animation_path)
            self.assertEqual(result.status_code, 302)
            self.assertEqual(result.location, 'https://media.example/file.gif')
            self.assertEqual(result.headers['Cache-Control'], 'no-store')
            sign.assert_called_once_with(f'r2:exercise-animations/{ANIMATIONS[plank.name]}')
            plank.is_active = False
            db.session.commit()
            self.assertEqual(self.client.get(animation_path).status_code, 404)
            self.assertEqual(self.client.get('/exercises/library/animations/unknown.gif').status_code, 404)
            sign.assert_called_once()

    def test_exercise_link_validation(self):
        seed_exercise_library()
        library_id = ExerciseLibrary.query.first().id
        base = {'name': 'X', 'sets': 3, 'reps': '12'}
        self.assertEqual(routes_workouts.exercise_fields({**base, 'exercise_library_id': str(library_id)})['exercise_library_id'], library_id)
        self.assertIsNone(routes_workouts.exercise_fields({**base, 'exercise_library_id': None})['exercise_library_id'])
        self.assertNotIn('exercise_library_id', routes_workouts.exercise_fields(base))
        for bad in ['nope', str(uuid4())]:
            with self.assertRaises(ValueError):
                routes_workouts.exercise_fields({**base, 'exercise_library_id': bad})

    @patch.dict(os.environ, {'SUBSCRIPTION_REQUIRED': 'true', 'FREEMIUM': 'true'})
    def test_plan_and_workout_can_be_renamed_by_their_owner_only(self):
        user = User(name='Atleta', email='renomeia@example.test', password_hash='unused')
        other = User(name='Outra pessoa', email='intrusa@example.test', password_hash='unused')
        db.session.add_all([user, other])
        db.session.flush()
        plan = WorkoutPlan(name='Plano IA', user_id=user.id)
        db.session.add(plan)
        db.session.flush()
        day = WorkoutDay(workout_plan_id=plan.id, user_id=user.id, name='Treino A')
        db.session.add(day)
        db.session.commit()
        mine = {'Authorization': 'Bearer ' + create_access_token(identity=str(user.id))}
        theirs = {'Authorization': 'Bearer ' + create_access_token(identity=str(other.id))}

        response = self.client.put(f'/workouts/day/{day.id}', json={'name': '  Peito   e tríceps '}, headers=mine)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(db.session.get(WorkoutDay, day.id).name, 'Peito e tríceps')
        response = self.client.put(f'/workouts/{plan.id}', json={'name': 'Meu plano'}, headers=mine)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(db.session.get(WorkoutPlan, plan.id).name, 'Meu plano')

        for body in ({'name': '   '}, {'name': 'x' * 81}, {}, None):
            self.assertEqual(self.client.put(f'/workouts/day/{day.id}', json=body, headers=mine).status_code, 400)
        self.assertEqual(self.client.put(f'/workouts/day/{day.id}', json={'name': 'Invasão'}, headers=theirs).status_code, 404)
        self.assertEqual(self.client.put(f'/workouts/{plan.id}', json={'name': 'Invasão'}, headers=theirs).status_code, 404)
        self.assertEqual(db.session.get(WorkoutDay, day.id).name, 'Peito e tríceps')
        self.assertEqual(db.session.get(WorkoutPlan, plan.id).name, 'Meu plano')

    def test_replacement_reuses_the_plan_row_and_keeps_premium_history(self):
        seed_exercise_library()
        original = ExerciseLibrary.query.filter_by(name='Prancha Frontal').one()
        replacement = ExerciseLibrary.query.filter_by(name='Flexão de Braço').one()
        user = User(name='Atleta', email='atleta@example.test', password_hash='unused', role='admin')
        other = User(name='Outra pessoa', email='outra@example.test', password_hash='unused')
        db.session.add_all([user, other])
        db.session.flush()
        plan = WorkoutPlan(name='Treino', user_id=user.id)
        db.session.add(plan)
        db.session.flush()
        day = WorkoutDay(workout_plan_id=plan.id, user_id=user.id)
        db.session.add(day)
        db.session.flush()
        exercise = Exercise(name=original.name, exercise_library_id=original.id, user_id=user.id, workout_day_id=day.id, sets=3)
        session = WorkoutSession(workout_day_id=day.id, user_id=user.id, status='in_progress')
        db.session.add_all([exercise, session])
        db.session.commit()
        headers = {'Authorization': 'Bearer ' + create_access_token(identity=str(user.id))}
        other_headers = {'Authorization': 'Bearer ' + create_access_token(identity=str(other.id))}
        self.assertEqual(self.client.post(f'/exercises/sessions/{session.id}/log-set', headers=headers, json={
            'exercise_id': str(exercise.id), 'set_number': 1, 'reps_done': 12, 'weight_used_kg': 10,
        }).status_code, 201)
        body = {'name': 'Nome ignorado', 'exercise_library_id': str(replacement.id), 'sets': 3, 'reps': '12'}
        path = f'/workouts/exercises/{exercise.id}'
        self.assertEqual(self.client.put(path, headers=headers, json=body).status_code, 409)
        session.status = 'completed'
        db.session.commit()
        self.assertEqual(self.client.put(path, headers=headers, json=body).status_code, 200)
        self.assertEqual(Exercise.query.count(), 1)
        self.assertEqual(ExerciseLibrary.query.count(), len(catalog.EXERCISES))
        self.assertEqual((exercise.name, exercise.exercise_library_id), (replacement.name, replacement.id))
        history_path = f'/exercises/library/{original.id}/history'
        locked = self.client.get(history_path, headers=other_headers)
        self.assertEqual(locked.status_code, 402)
        self.assertEqual(locked.get_json()['feature'], 'exercise_history')
        history = self.client.get(history_path, headers=headers).get_json()
        self.assertEqual(history['sessions'][0]['sets'][0]['reps'], 12)
        self.assertEqual(self.client.get(f'/exercises/library/{replacement.id}/history', headers=headers).get_json()['sessions'], [])
        other.role = 'admin'
        db.session.commit()
        self.assertEqual(self.client.get(history_path, headers=other_headers).get_json()['sessions'], [])


if __name__ == '__main__':
    unittest.main()
