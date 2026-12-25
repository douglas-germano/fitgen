"""Retry da geração do treino inicial (Sentry FITGEN-BACKEND-C / FITGEN-BACKEND-D).

Em produção o OpenRouter respondeu HTTP 429 e as 3 tentativas saíram em ~170 ms:
AIService.generate_json devolve None em vez de levantar, então o time.sleep que só
existia no except nunca rodava. Agora há espera crescente entre tentativas.
"""
import os
os.environ.setdefault('SECRET_KEY', 'isolated-test-secret-key')
os.environ.setdefault('JWT_SECRET_KEY', 'isolated-test-jwt-secret-key-32-chars')
os.environ.setdefault('DATABASE_URL', 'sqlite://')
import unittest
from unittest.mock import MagicMock, patch

from app.modules.training.application import workout_generator as wg


def plan(exercise_id=12, day='monday'):
    return {'plan_name': 'Plano', 'workout_days': [{'day_of_week': day, 'exercises': [{'exercise_id': exercise_id}]}]}


class WorkoutGeneratorRetryTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(wg, 'release_db_connection'))

    def _service(self, responses):
        service = wg.WorkoutGeneratorService.__new__(wg.WorkoutGeneratorService)
        service.ai = MagicMock()
        service.ai.generate_json.side_effect = responses
        service._build_prompt = MagicMock(return_value=('prompt', {12: {'id': 1, 'name': 'Remada', 'obj': None}}))
        service._save_plan_to_db = MagicMock(return_value='plano')
        return service

    def test_waits_between_attempts_when_ai_returns_none(self):
        service = self._service([None, None, plan()])
        with patch.object(wg.time, 'sleep') as sleep:
            self.assertEqual(service.generate_workout_plan(MagicMock(), MagicMock()), 'plano')
        self.assertEqual(service.ai.generate_json.call_count, 3)
        delays = [c.args[0] for c in sleep.call_args_list]
        self.assertEqual(len(delays), 2)
        self.assertGreater(delays[0], 0)
        self.assertGreater(delays[1], delays[0])

    def test_no_wait_after_last_failed_attempt(self):
        service = self._service([None, RuntimeError('HTTP 429'), None])
        with patch.object(wg.time, 'sleep') as sleep:
            with self.assertRaisesRegex(Exception, 'Failed to generate workout plan from AI'):
                service.generate_workout_plan(MagicMock(), MagicMock())
        self.assertEqual(sleep.call_count, 2)
        service._save_plan_to_db.assert_not_called()

    def test_no_wait_when_first_attempt_succeeds(self):
        service = self._service([plan()])
        with patch.object(wg.time, 'sleep') as sleep:
            service.generate_workout_plan(MagicMock(), MagicMock())
        sleep.assert_not_called()

    def test_exercise_number_as_text_is_accepted(self):
        service = self._service([plan('12')])
        service.generate_workout_plan(MagicMock(), MagicMock())
        saved = service._save_plan_to_db.call_args.args[1]
        self.assertEqual(saved['workout_days'][0]['exercises'][0]['exercise_id'], 12)

    def test_plan_without_valid_days_never_replaces_the_current_one(self):
        service = self._service([{'workout_days': []}, plan(99), plan(day='someday')])
        with patch.object(wg.time, 'sleep') as sleep:
            with self.assertRaises(Exception):
                service.generate_workout_plan(MagicMock(), MagicMock())
        self.assertEqual(sleep.call_count, 2)
        service._save_plan_to_db.assert_not_called()

    def test_preview_must_bring_every_chosen_day(self):
        service = self._service([plan(), plan(day='tuesday')])
        with patch.object(wg.time, 'sleep'):
            service.generate_workout_plan(MagicMock(), MagicMock(), preferences={'days': ['tuesday'], 'location': 'gym'})
        self.assertEqual(service.ai.generate_json.call_count, 2)


if __name__ == '__main__':
    unittest.main()
