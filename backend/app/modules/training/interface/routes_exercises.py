import gzip
import math
import uuid

from flask import Blueprint, request, jsonify, redirect
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.shared import storage
from app.shared.extensions import db
from app.shared.subscription_access import EXERCISE_HISTORY_FEATURE, access_payload, user_has_access
from app.modules.identity.domain.models import User
from app.modules.training.application.session_service import finish_session as finish_session_for, start_session as start_session_for
from app.modules.training.application.exercise_animations import ANIMATION_STORAGE_KIND, exercise_animation_url
from app.modules.training.domain.models import WorkoutSession, ExerciseLog, Exercise, WorkoutDay
from app.modules.training.domain.exercise_library import ExerciseLibrary
from datetime import datetime, timedelta
from app.shared.utils.timezone import iso_app_clock, now_cuiaba

exercises_bp = Blueprint('exercises', __name__)


def _lines(text):
    return [line.strip() for line in (text or '').splitlines() if line.strip()]


def library_item(ex):
    return {
        'id': str(ex.id),
        'name': ex.name,
        'category': ex.category,
        'difficulty_level': ex.difficulty_level,
        'muscle_groups': ex.muscle_groups or [],
        'equipment_needed': ex.equipment_needed or [],
        'description': ex.description,
        'instructions': _lines(ex.instructions),
        'tips': _lines(ex.tips),
        'common_mistakes': _lines(ex.common_mistakes),
        'video_url': ex.video_url,
        'thumbnail_url': ex.thumbnail_url,
        'animation_url': exercise_animation_url(ex),
        'met': ex.met,
        'mechanic': ex.mechanic,
        'force_type': ex.force_type,
        'is_unilateral': ex.is_unilateral,
        'movement_patterns': ex.movement_patterns or [],
        'aliases': ex.aliases or [],
    }


@exercises_bp.route('/library', methods=['GET'])
@jwt_required()
def get_library():
    """The whole active exercise catalog (small; the app searches and filters it locally)."""
    rows = ExerciseLibrary.query.filter_by(is_active=True).order_by(ExerciseLibrary.name).all()
    response = jsonify([library_item(ex) for ex in rows])
    # ~700 exercises are close to 1 MB of JSON; gzip brings that to about a fifth.
    if 'gzip' in request.headers.get('Accept-Encoding', ''):
        response.set_data(gzip.compress(response.get_data(), compresslevel=6))
        response.headers['Content-Encoding'] = 'gzip'
        response.headers['Vary'] = 'Accept-Encoding'
    return response, 200


@exercises_bp.route('/library/<uuid:exercise_id>', methods=['GET'])
@jwt_required()
def get_library_exercise(exercise_id):
    ex = ExerciseLibrary.query.filter_by(id=exercise_id, is_active=True).first()
    if not ex:
        return jsonify({'msg': 'Exercício não encontrado.'}), 404
    return jsonify(library_item(ex)), 200


@exercises_bp.get('/library/<uuid:exercise_id>/history')
@jwt_required()
def get_library_exercise_history(exercise_id):
    user_id = uuid.UUID(get_jwt_identity())
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({'msg': 'Conta não encontrada.'}), 401
    if not user_has_access(user):
        return jsonify({
            'code': 'premium_required',
            'feature': EXERCISE_HISTORY_FEATURE,
            'msg': 'O histórico por exercício faz parte do FitGen Premium.',
            **access_payload(user),
        }), 402
    if not db.session.get(ExerciseLibrary, exercise_id):
        return jsonify({'msg': 'Exercício não encontrado.'}), 404

    page = max(1, request.args.get('page', default=1, type=int))
    page_size = 20
    logged_sets = ExerciseLog.query.filter_by(
        user_id=user_id, exercise_library_id=exercise_id, completed=True,
    )
    session_ids = logged_sets.with_entities(ExerciseLog.workout_session_id)
    sessions = (WorkoutSession.query.filter_by(user_id=user_id, status='completed')
                .filter(WorkoutSession.id.in_(session_ids.statement))
                .order_by(WorkoutSession.started_at.desc(), WorkoutSession.id.desc())
                .offset((page - 1) * page_size).limit(page_size + 1).all())
    visible_sessions = sessions[:page_size]
    history = {session.id: {
        'id': str(session.id),
        'started_at': iso_app_clock(session.started_at),
        'sets': [],
    } for session in visible_sessions}
    if history:
        logs = (logged_sets.filter(ExerciseLog.workout_session_id.in_(history))
                .order_by(ExerciseLog.created_at, ExerciseLog.id).all())
        for log in logs:
            history[log.workout_session_id]['sets'].append({
                'id': str(log.id),
                'set_number': log.set_number,
                'reps': log.reps_done,
                'weight_kg': log.weight_used_kg,
            })
    return jsonify({'sessions': list(history.values()), 'has_more': len(sessions) > page_size})


RECORD_WINDOW_DAYS = 14


def recent_records(rows, since, limit=3):
    """Exercises whose heaviest set since `since` beats every earlier session.

    `rows` are (library_id, name, started_at, weight_kg) for completed, weighted sets. The first
    time an exercise is logged is not a record: there is nothing to beat yet.
    """
    best = {}
    for library_id, name, started_at, weight in rows:
        entry = best.setdefault(library_id, {'name': name, 'before': 0.0, 'recent': 0.0, 'at': None})
        if started_at < since:
            entry['before'] = max(entry['before'], weight)
        elif weight > entry['recent'] or (weight == entry['recent'] and started_at < entry['at']):
            entry['recent'], entry['at'] = weight, started_at
    records = [{
        'exercise_library_id': str(library_id),
        'name': entry['name'],
        'weight_kg': entry['recent'],
        'previous_kg': entry['before'],
        'achieved_at': iso_app_clock(entry['at']),
    } for library_id, entry in best.items() if entry['before'] > 0 and entry['recent'] > entry['before']]
    return sorted(records, key=lambda record: record['achieved_at'], reverse=True)[:limit]


@exercises_bp.get('/records/recent')
@jwt_required()
def get_recent_records():
    """Personal records (heaviest completed set) set in the last two weeks."""
    user_id = uuid.UUID(get_jwt_identity())
    since = now_cuiaba() - timedelta(days=RECORD_WINDOW_DAYS)
    weighted = (db.session.query(ExerciseLog.exercise_library_id)
                .join(WorkoutSession, WorkoutSession.id == ExerciseLog.workout_session_id)
                .filter(ExerciseLog.user_id == user_id, ExerciseLog.completed.is_(True),
                        ExerciseLog.exercise_library_id.isnot(None), ExerciseLog.weight_used_kg > 0,
                        WorkoutSession.status == 'completed'))
    touched = weighted.filter(WorkoutSession.started_at >= since).distinct()
    rows = (weighted.join(ExerciseLibrary, ExerciseLibrary.id == ExerciseLog.exercise_library_id)
            .filter(ExerciseLog.exercise_library_id.in_(touched.subquery().select()))
            .with_entities(ExerciseLog.exercise_library_id, ExerciseLibrary.name,
                           WorkoutSession.started_at, ExerciseLog.weight_used_kg)
            .all())
    return jsonify(recent_records(rows, since)), 200


@exercises_bp.get('/library/animations/<filename>')
def get_exercise_animation(filename):
    """Deliver only media linked to an active official catalog entry."""
    if not ExerciseLibrary.query.filter_by(animation_key=filename, is_active=True).first():
        return jsonify({'msg': 'Animação não encontrada.'}), 404
    url = storage.signed_url(f'{storage.SCHEME}{ANIMATION_STORAGE_KIND}/{filename}')
    if not url:
        return jsonify({'msg': 'Animação temporariamente indisponível.'}), 503
    response = redirect(url)
    response.headers['Cache-Control'] = 'no-store'
    return response


@exercises_bp.route('/sessions/active', methods=['GET'])
@jwt_required()
def get_active_session():
    user_id = get_jwt_identity()
    session = WorkoutSession.query.filter_by(user_id=user_id, status='in_progress').first()
    if not session:
        return jsonify({'msg': 'Nenhuma sessão ativa.'}), 404
    day = WorkoutDay.query.filter_by(id=session.workout_day_id, user_id=user_id).first()
    if not day:
        return jsonify({'msg': 'Treino não encontrado.'}), 404
    return jsonify({
        'session_id': str(session.id), 'workout_day_id': str(day.id),
        'plan_id': str(day.workout_plan_id), 'started_at': iso_app_clock(session.started_at),
        'elapsed_seconds': max(0, int((now_cuiaba() - session.started_at).total_seconds())),
        'logs': [{'exercise_id': str(log.exercise_id), 'set_number': log.set_number,
                  'reps_done': log.reps_done, 'weight_used_kg': log.weight_used_kg}
                 for log in session.logs if log.completed],
    }), 200

@exercises_bp.route('/sessions/start', methods=['POST'])
@jwt_required()
def start_session():
    """
    Start a workout session
    ---
    tags:
      - Exercises
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - workout_day_id
          properties:
            workout_day_id:
              type: string
    responses:
      201:
        description: Session started
      409:
        description: Active session already exists
      404:
        description: Workout day not found
    """
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json(silent=True) or {}
    try:
        workout_day_id = uuid.UUID(str(data.get('workout_day_id')))
    except ValueError:
        return jsonify({"msg": "workout_day_id is required"}), 400
    session, created = start_session_for(user_id, workout_day_id)
    if not session:
        return jsonify({"msg": "Treino não encontrado."}), 404
    if not created:
        return jsonify({"msg": "Já existe um treino em andamento.", "session_id": session.id}), 409
    return jsonify({"msg": "Session started", "session_id": session.id}), 201


@exercises_bp.route('/sessions/<uuid:session_id>/log-set', methods=['POST'])
@jwt_required()
def log_set(session_id):
    """
    Log a set for an exercise
    ---
    tags:
      - Exercises
    parameters:
      - in: path
        name: session_id
        type: string
        required: true
      - in: body
        name: body
        schema:
          type: object
          required:
            - exercise_id
            - reps_done
            - weight_used_kg
          properties:
            exercise_id:
              type: string
            set_number:
              type: integer
            reps_done:
              type: integer
            weight_used_kg:
              type: number
    responses:
      201:
        description: Set logged
      404:
        description: Active session not found
    """
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json(silent=True) or {}

    session = WorkoutSession.query.filter_by(id=session_id, user_id=user_id).first()
    if not session or session.status != 'in_progress':
        return jsonify({"msg": "Este treino não está mais em andamento."}), 404
        
    try:
        exercise_id = uuid.UUID(str(data.get('exercise_id')))
    except ValueError:
        return jsonify({'msg': 'Exercício não encontrado neste treino.'}), 404
    exercise = Exercise.query.filter_by(id=exercise_id, user_id=user_id, workout_day_id=session.workout_day_id).first()
    if not exercise:
        return jsonify({'msg': 'Exercício não encontrado neste treino.'}), 404
    reps = data.get('reps_done')
    weight = data.get('weight_used_kg')
    set_number = data.get('set_number', 1)
    if (isinstance(reps, bool) or not isinstance(reps, int) or not 0 < reps <= 1000 or
            isinstance(weight, bool) or not isinstance(weight, (int, float)) or not math.isfinite(weight) or not 0 <= weight <= 2000 or
            isinstance(set_number, bool) or not isinstance(set_number, int) or not 1 <= set_number <= (exercise.sets or 0)):
        return jsonify({'msg': 'Informe série, repetições e peso válidos.'}), 400
    existing = ExerciseLog.query.filter_by(workout_session_id=session.id, exercise_id=exercise.id, set_number=set_number).first()
    if existing:
        # Re-posting a set corrects it (the app lets the user edit a finished set);
        # a retry with identical values is a no-op.
        existing.reps_done = reps
        existing.weight_used_kg = weight
        db.session.commit()
        return jsonify({'msg': 'Série atualizada.', 'log_id': str(existing.id)}), 200
    
    log = ExerciseLog(
        workout_session_id=session.id,
        exercise_id=exercise_id,
        exercise_library_id=exercise.exercise_library_id,
        user_id=user_id,
        set_number=data.get('set_number', 1),
        reps_done=data.get('reps_done'),
        weight_used_kg=data.get('weight_used_kg'),
        completed=True
    )
    
    db.session.add(log)
    db.session.commit()
    
    return jsonify({"msg": "Set logged", "log_id": log.id}), 201

def session_detail(session, day=None):
    """A finished (or open) session with its logged sets grouped by exercise, in the order they were done."""
    logs = sorted((log for log in session.logs if log.completed),
                  key=lambda log: (log.created_at or datetime.min, log.set_number or 0))
    names = {}
    exercise_ids = {log.exercise_id for log in logs}
    if exercise_ids:
        names = {ex.id: ex.name for ex in Exercise.query.filter(Exercise.id.in_(exercise_ids)).all()}
    groups = {}
    for log in logs:
        group = groups.setdefault(log.exercise_id, {
            'exercise_id': str(log.exercise_id),
            'exercise_library_id': str(log.exercise_library_id) if log.exercise_library_id else None,
            'name': names.get(log.exercise_id) or 'Exercício',
            'sets': [],
        })
        group['sets'].append({'set_number': log.set_number, 'reps': log.reps_done, 'weight_kg': log.weight_used_kg})
    for group in groups.values():
        group['sets'].sort(key=lambda item: item['set_number'] or 0)
    volume = sum((log.reps_done or 0) * (log.weight_used_kg or 0) for log in logs)
    return {
        'id': str(session.id),
        'status': session.status,
        'workout_name': day.name if day and day.name else 'Treino',
        'started_at': iso_app_clock(session.started_at),
        'completed_at': iso_app_clock(session.completed_at),
        'duration_seconds': session.total_duration_seconds or 0,
        'calories': session.calories_burned,
        'notes': session.notes,
        'total_sets': len(logs),
        'total_volume_kg': round(volume, 1),
        'exercises': list(groups.values()),
    }


@exercises_bp.route('/sessions/<uuid:session_id>', methods=['GET'])
@jwt_required()
def get_session(session_id):
    """One workout session with its sets, for the history detail screen."""
    user_id = uuid.UUID(get_jwt_identity())
    session = WorkoutSession.query.filter_by(id=session_id, user_id=user_id).first()
    if not session:
        return jsonify({'msg': 'Treino não encontrado.'}), 404
    day = WorkoutDay.query.filter_by(id=session.workout_day_id, user_id=user_id).first()
    return jsonify(session_detail(session, day)), 200


@exercises_bp.route('/sessions/<uuid:session_id>', methods=['DELETE'])
@jwt_required()
def discard_session(session_id):
    """Throw away a workout that is still in progress, with its sets. Finished workouts stay."""
    user_id = uuid.UUID(get_jwt_identity())
    session = WorkoutSession.query.filter_by(id=session_id, user_id=user_id).first()
    if not session:
        return jsonify({'msg': 'Treino não encontrado.'}), 404
    if session.status != 'in_progress':
        return jsonify({'msg': 'Só dá para descartar um treino em andamento.'}), 409
    db.session.delete(session)
    db.session.commit()
    return '', 204


@exercises_bp.route('/sessions/<uuid:session_id>/finish', methods=['PUT'])
@jwt_required()
def finish_session(session_id):
    """
    Finish a workout session
    ---
    tags:
      - Exercises
    parameters:
      - in: path
        name: session_id
        type: string
        required: true
      - in: body
        name: body
        schema:
          type: object
          properties:
            notes:
              type: string
    responses:
      200:
        description: Session finished
      404:
        description: Session not found
    """
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json(silent=True) or {}
    # The lock makes a double tap (or a retry on a bad connection) count once.
    session = WorkoutSession.query.filter_by(id=session_id, user_id=user_id).with_for_update().first()
    if not session:
        return jsonify({"msg": "Treino não encontrado."}), 404
    if session.status == 'completed':
        return jsonify({'msg': 'Session finished', 'saved': True, 'duration': session.total_duration_seconds, 'calories': session.calories_burned}), 200
    if session.status == 'cancelled':
        return jsonify({'msg': 'Nenhuma série registrada.', 'saved': False, 'duration': 0, 'calories': 0}), 200
    if session.status != 'in_progress':
        return jsonify({'msg': 'O treino não está em andamento.'}), 409

    notes = data.get('notes')
    saved = finish_session_for(user_id, session, notes.strip()[:2000] if isinstance(notes, str) else None)
    if not saved:
        return jsonify({'msg': 'Nenhuma série registrada.', 'saved': False, 'duration': 0, 'calories': 0}), 200
    return jsonify({
        "msg": "Session finished",
        "saved": True,
        "duration": session.total_duration_seconds,
        "calories": session.calories_burned
    }), 200


@exercises_bp.route('/history', methods=['GET'])
@jwt_required()
def get_history():
    """
    Get workout session history
    ---
    tags:
      - Exercises
    responses:
      200:
        description: List of completed sessions
    """
    user_id = uuid.UUID(get_jwt_identity())
    days = request.args.get('days', type=int)
    limit = max(1, min(request.args.get('limit', default=50, type=int), 1000))

    query = db.session.query(WorkoutSession, WorkoutDay.name).outerjoin(
        WorkoutDay, WorkoutDay.id == WorkoutSession.workout_day_id,
    ).filter(WorkoutSession.user_id == user_id, WorkoutSession.status == 'completed')
    if days and 0 < days <= 36500:
        query = query.filter(WorkoutSession.completed_at >= now_cuiaba() - timedelta(days=days))
    rows = query.order_by(WorkoutSession.completed_at.desc()).limit(limit).all()
    return jsonify([{
        "id": session.id,
        "started_at": iso_app_clock(session.started_at),
        "completed_at": iso_app_clock(session.completed_at),
        "duration_seconds": session.total_duration_seconds,
        "workout_name": name or 'Treino',
        # Lets the app tell which planned day a session did, even after the day is renamed.
        "workout_day_id": str(session.workout_day_id) if session.workout_day_id else None,
        "calories": session.calories_burned
    } for session, name in rows]), 200
