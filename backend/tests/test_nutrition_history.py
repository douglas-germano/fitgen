"""/api/nutrition/history answers in the {data, summary} shape every app reads (one route, not two)."""
import os
os.environ.setdefault('SECRET_KEY', 'isolated-nutrition-history')
os.environ.setdefault('JWT_SECRET_KEY', 'isolated-nutrition-history-jwt-32ch')
os.environ.setdefault('DATABASE_URL', 'sqlite://')
import tempfile
import unittest
from datetime import datetime

from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token

from app.shared.extensions import db
from app.shared import model_registry  # noqa: F401
from app.modules.identity.domain.models import User
from app.modules.nutrition.domain.models import Meal
from app.modules.nutrition.interface.routes_history import nutrition_history_bp
from app.modules.nutrition.interface.routes_nutrition import nutrition_bp


class NutritionHistoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.app = Flask(__name__, instance_path=self.tmp.name)
        self.app.config.update(SQLALCHEMY_DATABASE_URI='sqlite://', JWT_SECRET_KEY='isolated-nutrition-history-jwt-32ch', TESTING=True, RATELIMIT_ENABLED=False)
        db.init_app(self.app); JWTManager(self.app)
        # Same order as app/__init__.py: nutrition_bp first.
        self.app.register_blueprint(nutrition_bp, url_prefix='/api/nutrition')
        self.app.register_blueprint(nutrition_history_bp, url_prefix='/api/nutrition')
        self.ctx = self.app.app_context(); self.ctx.push(); self.addCleanup(self.ctx.pop)
        db.metadata.create_all(db.engine, tables=[db.metadata.tables[n] for n in ('users', 'meals')])
        self.addCleanup(db.engine.dispose); self.addCleanup(db.session.remove)
        self.user = User(name='Pessoa', email='nh@test.invalid', password_hash='unused')
        db.session.add(self.user); db.session.commit()
        self.headers = {'Authorization': 'Bearer ' + create_access_token(identity=str(self.user.id))}

    def test_single_route_with_data_and_summary(self):
        rules = [r.endpoint for r in self.app.url_map.iter_rules() if r.rule == '/api/nutrition/history']
        self.assertEqual(rules, ['nutrition_history.get_nutrition_history'])
        for hour, kcal in ((8, 300), (13, 600)):
            db.session.add(Meal(user_id=self.user.id, name='x', calories=kcal, protein_g=10, carbs_g=20, fat_g=5, consumed_at=datetime(2026, 12, 9, hour)))
        db.session.commit()
        res = self.app.test_client().get('/api/nutrition/history?period=dia&start_date=2026-12-03&end_date=2026-12-10', headers=self.headers)
        self.assertEqual(res.status_code, 200, res.json)
        self.assertEqual(res.json['data'], [{'date': '2026-12-09', 'calories': 900, 'protein': 20, 'carbs': 40, 'fats': 10, 'meals_count': 2}])
        self.assertEqual(res.json['summary']['avg_calories'], 900)


if __name__ == '__main__':
    unittest.main()
