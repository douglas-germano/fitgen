"""What a profile edit may contain."""
from datetime import datetime

from app.modules.identity.application.onboarding import MIN_AGE
from app.modules.training.application.practices import WEEK
from app.shared.validation import number, text

NUMBERS = {
    'age': (MIN_AGE, 100, 'a idade', True), 'height_cm': (100, 250, 'a altura em cm', False),
    'current_weight_kg': (30, 350, 'o peso', False), 'target_weight_kg': (30, 350, 'o peso desejado', False),
    'workout_duration_minutes': (5, 300, 'a duração do treino', True),
}
CHOICES = {
    'gender': ('male', 'female', 'other'),
    'activity_level': ('sedentary', 'light', 'moderate', 'active', 'very_active'),
    'fitness_goal': ('lose_weight', 'gain_muscle', 'maintain', 'gain_strength', 'improve_health'),
}
TEXTS = {'injuries_limitations': (2000, 'as lesões e limitações'), 'dietary_restrictions': (2000, 'as restrições alimentares')}


def profile_changes(data):
    """{field: value} for the fields sent, checked. ValueError carries the message for the person."""
    if not isinstance(data, dict):
        raise ValueError('Informe o que mudar no perfil.')
    changes = {}
    for field, (low, high, label, whole) in NUMBERS.items():
        if field in data:
            changes[field] = number(data[field], low, high, label, integer=whole, optional=True)
    for field, options in CHOICES.items():
        if data.get(field):
            if data[field] not in options:
                raise ValueError('Revise as opções escolhidas.')
            changes[field] = data[field]
    for field, (limit, label) in TEXTS.items():
        if field in data:
            changes[field] = text(data[field], limit, label, optional=True)
    if 'available_days' in data:
        days = data['available_days'] or []
        if not isinstance(days, list) or any(day not in WEEK for day in days):
            raise ValueError('Revise os dias de treino.')
        changes['available_days'] = [day for day in WEEK if day in days]
    if 'equipment_available' in data:
        items = data['equipment_available'] or []
        if not isinstance(items, list) or len(items) > 30 or any(not isinstance(item, str) or len(item) > 60 for item in items):
            raise ValueError('Revise os equipamentos.')
        changes['equipment_available'] = items
    return changes


def current_age(profile, today):
    """From the birth date given at sign-up, so it moves on by itself; else the age that was typed."""
    try:
        birth = datetime.strptime((profile.onboarding_answers or {})['birth_date'], '%d/%m/%Y').date()
    except (AttributeError, KeyError, TypeError, ValueError):
        return profile.age
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
