from sqlalchemy import inspect, text

from app.shared.extensions import db
from app.modules.training.data.exercise_catalog import EXERCISES, validate
from app.modules.training.domain.exercise_library import ExerciseLibrary
from app.modules.training.application.exercise_animations import ANIMATIONS

FIELDS = ('category', 'difficulty_level', 'muscle_groups', 'equipment_needed',
          'description', 'instructions', 'tips', 'common_mistakes')
DATA_FIELDS = ('movekit_slug', 'met', 'mechanic', 'force_type', 'is_unilateral',
               'movement_patterns', 'aliases', 'featured')


def ensure_animation_column():
    # Production was provisioned from a schema snapshot without Alembic history.
    with db.engine.begin() as connection:
        columns = inspect(connection).get_columns('exercise_library')
        if not any(column['name'] == 'animation_key' for column in columns):
            guard = ' IF NOT EXISTS' if connection.dialect.name == 'postgresql' else ''
            connection.execute(text(
                f'ALTER TABLE exercise_library ADD COLUMN{guard} animation_key VARCHAR(255)'
            ))


def ensure_exercise_history_schema():
    with db.engine.begin() as connection:
        columns = inspect(connection).get_columns('exercise_logs')
        if any(column['name'] == 'exercise_library_id' for column in columns):
            return
        guard = ' IF NOT EXISTS' if connection.dialect.name == 'postgresql' else ''
        connection.execute(text(
            f'ALTER TABLE exercise_logs ADD COLUMN{guard} exercise_library_id UUID'
        ))
        # Match legacy entries only when the name is identical to an active catalog entry.
        connection.execute(text("""
            UPDATE exercises SET exercise_library_id = (
                SELECT id FROM exercise_library WHERE name = exercises.name AND is_active = TRUE
            )
            WHERE exercise_library_id IS NULL AND EXISTS (
                SELECT 1 FROM exercise_library WHERE name = exercises.name AND is_active = TRUE
            )
        """))
        connection.execute(text("""
            UPDATE exercise_logs SET exercise_library_id = (
                SELECT exercise_library_id FROM exercises WHERE id = exercise_logs.exercise_id
            )
            WHERE exercise_library_id IS NULL
        """))
        connection.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_exercise_logs_user_library
            ON exercise_logs (user_id, exercise_library_id)
        """))


def seed_exercise_library(overwrite=False):
    """Load the official catalog into exercise_library, matching rows by MoveKit slug, then name.

    Missing exercises are created. Existing ones only get their empty text fields filled,
    so edits made in the admin panel survive redeploys; `overwrite` resets them to the
    catalog. The MoveKit data fields (DATA_FIELDS) always follow the catalog: the admin
    panel does not edit them. Returns (created, updated).
    """
    validate()
    rows = ExerciseLibrary.query.all()
    by_slug = {row.movekit_slug: row for row in rows if row.movekit_slug}
    by_name = {row.name: row for row in rows}
    created = updated = 0
    for data in EXERCISES:
        name = data['name']
        animation_key = ANIMATIONS.get(name)
        row = by_slug.get(data['movekit_slug']) or by_name.get(name)
        if row is None:
            db.session.add(ExerciseLibrary(name=name, is_active=True, animation_key=animation_key,
                                           **{key: data[key] for key in FIELDS + DATA_FIELDS}))
            created += 1
            continue
        changed = bool(animation_key and animation_key != row.animation_key)
        if changed:
            row.animation_key = animation_key
        for key in FIELDS:
            if (overwrite or not getattr(row, key)) and getattr(row, key) != data[key]:
                setattr(row, key, data[key])
                changed = True
        for key in DATA_FIELDS:
            if getattr(row, key) != data[key]:
                setattr(row, key, data[key])
                changed = True
        updated += changed
    db.session.commit()
    return created, updated
