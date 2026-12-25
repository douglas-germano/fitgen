from app.shared.extensions import db
from app.modules.analytics.domain.body_metrics import BodyMetric
from app.modules.identity.domain.models import UserProfile
from app.modules.analytics.domain.health_import import HealthImport
from app.modules.analytics.domain.metrics_calculator import refresh_energy
from app.shared.utils.timezone import iso_app_clock, now_cuiaba
from app.shared.validation import number, text

class MetricsService:
    @staticmethod
    def calculate_bmi(weight_kg, height_cm):
        if not weight_kg or not height_cm:
            return None
        height_m = height_cm / 100
        return weight_kg / (height_m ** 2)

    @staticmethod
    def calculate_body_fat(weight_kg, height_cm, age, gender):
        """
        Calculates Body Fat Percentage using Deurenberg formula:
        Adult body fat % = (1.20 × BMI) + (0.23 × age) - (10.8 × sex) - 5.4
        Sex: 1 for male, 0 for female
        """
        if not weight_kg or not height_cm or not age or not gender:
            return None
            
        try:
            bmi = MetricsService.calculate_bmi(weight_kg, height_cm)
            if not bmi:
                return None
                
            # Sex: 1 for male, 0 for female
            # Case-insensitive check for male
            gender_factor = 1 if str(gender).lower() == 'male' else 0
            
            body_fat = (1.20 * bmi) + (0.23 * age) - (10.8 * gender_factor) - 5.4
            return round(max(body_fat, 0), 1)
        except (TypeError, ValueError, ZeroDivisionError):
            return None

    @staticmethod
    def calculate_muscle_mass(weight_kg, height_cm, gender, body_fat_percentage=None):
        """
        Calculates estimated muscle mass in kg.
        
        Two approaches:
        1. If body fat % is known: Muscle ≈ Lean Mass × 0.5
           Lean Mass = Weight × (1 - Body Fat % / 100)
        
        2. If body fat % unknown: Use Boer formula for Lean Mass × 0.5
           Boer Formula for Fat-Free Mass (FFM):
           - Male: FFM = (0.407 × weight) + (0.267 × height_cm) - 19.2
           - Female: FFM = (0.252 × weight) + (0.473 × height_cm) - 48.3
        
        Muscle mass is approximately 50% of lean/fat-free mass.
        """
        if not weight_kg or not height_cm or not gender:
            return None
            
        try:
            is_male = str(gender).lower() == 'male'
            
            # Approach 1: If we have body fat percentage
            if body_fat_percentage is not None and body_fat_percentage > 0:
                lean_mass = weight_kg * (1 - body_fat_percentage / 100)
                muscle_mass = lean_mass * 0.5
                return round(muscle_mass, 1)
            
            # Approach 2: Use Boer formula for lean mass
            if is_male:
                ffm = (0.407 * weight_kg) + (0.267 * height_cm) - 19.2
            else:
                ffm = (0.252 * weight_kg) + (0.473 * height_cm) - 48.3
            
            muscle_mass = ffm * 0.5
            return round(max(muscle_mass, 0), 1)
            
        except (TypeError, ValueError, ZeroDivisionError):
            return None

    # field -> (lowest, highest, how the app calls it)
    LIMITS = {
        'weight_kg': (30, 350, 'o peso'),
        'body_fat_percentage': (1, 75, 'o percentual de gordura'),
        'muscle_mass_kg': (5, 150, 'a massa muscular'),
        'waist_cm': (30, 250, 'a cintura'),
        'chest_cm': (30, 250, 'o peito'),
        'arm_cm': (10, 100, 'o braço'),
        'thigh_cm': (20, 150, 'a coxa'),
    }

    @staticmethod
    def check(data):
        """The measures present in `data`, checked. An empty value clears the measure."""
        return {field: number(data[field], low, high, label, optional=True)
                for field, (low, high, label) in MetricsService.LIMITS.items() if field in data}

    @staticmethod
    def sync_profile(user_id):
        """The profile's weight is the latest one measured; calorie estimates follow it. The caller commits."""
        latest = MetricsService._latest(user_id, weight_only=True)
        profile = UserProfile.query.filter_by(user_id=user_id).first()
        if latest and profile and profile.current_weight_kg != latest.weight_kg:
            profile.current_weight_kg = latest.weight_kg
            refresh_energy(profile)

    @staticmethod
    def log_metric(user_id, data):
        """Records a measurement and updates the profile. ValueError (message for the person) when invalid."""
        user_id = MetricsService._uid(user_id)
        values = {field: value for field, value in MetricsService.check(data).items() if value is not None}
        if not values:
            raise ValueError('Informe ao menos uma medida.')
        notes = text(data.get('notes'), 1000, 'as observações', optional=True) or None
        profile = UserProfile.query.filter_by(user_id=user_id).first()
        weight = values.get('weight_kg')
        if weight is not None and profile:
            # Estimates from the body's proportions, when the person has no scale that measures them.
            if 'body_fat_percentage' not in values:
                values['body_fat_percentage'] = MetricsService.calculate_body_fat(
                    weight, profile.height_cm, profile.age, profile.gender)
            if 'muscle_mass_kg' not in values:
                values['muscle_mass_kg'] = MetricsService.calculate_muscle_mass(
                    weight, profile.height_cm, profile.gender, body_fat_percentage=values['body_fat_percentage'])
        # The column does not take empty: 0 is "not measured this time", and no screen counts it as a weight.
        metric = BodyMetric(user_id=user_id, notes=notes, recorded_at=now_cuiaba(), **{**values, 'weight_kg': weight or 0})
        db.session.add(metric)
        db.session.flush()
        if weight is not None:
            MetricsService.sync_profile(user_id)
        db.session.commit()
        if weight is not None:
            from app.modules.gamification.application.service import GamificationService
            GamificationService.check_achievements(user_id)
        return metric

    @staticmethod
    def _uid(user_id):
        import uuid
        return user_id if isinstance(user_id, uuid.UUID) else uuid.UUID(str(user_id))

    @staticmethod
    def get_history(user_id, metric_type='weight', limit=30):
        """The last `limit` values of one measure, oldest first."""
        column = {'weight': BodyMetric.weight_kg, 'fat': BodyMetric.body_fat_percentage,
                  'muscle': BodyMetric.muscle_mass_kg, 'waist': BodyMetric.waist_cm}.get(metric_type)
        if column is None:
            return []
        query = db.session.query(BodyMetric.id, BodyMetric.recorded_at, column).filter(
            BodyMetric.user_id == MetricsService._uid(user_id), column > 0).order_by(BodyMetric.recorded_at.desc())
        rows = query.limit(limit).all() if limit else query.all()
        return [{"id": str(metric_id), "date": iso_app_clock(at), "value": value} for metric_id, at, value in reversed(rows)]

    EDITABLE_FIELDS = ('weight_kg', 'body_fat_percentage', 'muscle_mass_kg', 'waist_cm')

    @staticmethod
    def _find(user_id, metric_id):
        import uuid
        try:
            mid = metric_id if isinstance(metric_id, uuid.UUID) else uuid.UUID(str(metric_id))
            uid = user_id if isinstance(user_id, uuid.UUID) else uuid.UUID(str(user_id))
        except (ValueError, AttributeError):
            return None
        return BodyMetric.query.filter_by(id=mid, user_id=uid).first()

    @staticmethod
    def _latest(user_id, exclude_id=None, weight_only=False):
        query = BodyMetric.query.filter_by(user_id=MetricsService._uid(user_id))
        if exclude_id is not None:
            query = query.filter(BodyMetric.id != exclude_id)
        if weight_only:
            query = query.filter(BodyMetric.weight_kg > 0)
        return query.order_by(BodyMetric.recorded_at.desc()).first()

    @staticmethod
    def serialize_entry(m):
        return {
            "id": str(m.id),
            "recorded_at": iso_app_clock(m.recorded_at),
            "weight_kg": m.weight_kg or None,
            "body_fat_percentage": m.body_fat_percentage,
            "muscle_mass_kg": m.muscle_mass_kg,
            "waist_cm": m.waist_cm,
            "notes": m.notes,
        }

    @staticmethod
    def list_entries(user_id, limit=60):
        query = BodyMetric.query.filter_by(user_id=MetricsService._uid(user_id)).order_by(BodyMetric.recorded_at.desc())
        if limit:
            query = query.limit(limit)
        return [MetricsService.serialize_entry(m) for m in query.all()]

    @staticmethod
    def update_metric(user_id, metric_id, data):
        """Updates an owned record. Returns None when not found; raises ValueError on invalid input."""
        metric = MetricsService._find(user_id, metric_id)
        if not metric:
            return None
        changes = MetricsService.check({k: v for k, v in data.items() if k in MetricsService.EDITABLE_FIELDS})
        if 'notes' in data:
            changes['notes'] = text(data['notes'], 1000, 'as observações', optional=True) or None
        if 'weight_kg' in changes and changes['weight_kg'] is None:
            changes['weight_kg'] = 0
        for field, value in changes.items():
            setattr(metric, field, value)
        if not any(getattr(metric, field) for field in MetricsService.LIMITS):
            raise ValueError('Deixe ao menos uma medida ou exclua o registro.')
        db.session.flush()
        if 'weight_kg' in changes:
            MetricsService.sync_profile(metric.user_id)
        db.session.commit()
        return metric

    @staticmethod
    def delete_metric(user_id, metric_id):
        """Deletes an owned record. Returns False when not found."""
        metric = MetricsService._find(user_id, metric_id)
        if not metric:
            return False
        owner_id = metric.user_id
        # An imported weight stays known as "already seen", so the next sync does not bring it back.
        HealthImport.query.filter_by(metric_id=metric.id).update({'metric_id': None}, synchronize_session=False)
        db.session.delete(metric)
        db.session.flush()
        MetricsService.sync_profile(owner_id)
        db.session.commit()
        return True
