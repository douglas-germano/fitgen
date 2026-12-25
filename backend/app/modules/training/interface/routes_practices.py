from datetime import datetime, timedelta, timezone
from uuid import UUID

from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required
from sqlalchemy.exc import IntegrityError

from app.modules.gamification.application.service import GamificationService
from app.modules.identity.domain.models import User
from app.modules.training.application.practices import SESSION_NAMES
from app.modules.training.domain.models import PracticeSession
from app.shared.extensions import db
from app.shared.user_timezone import timezone_for, today_for

practices_bp = Blueprint('practices', __name__)

# Same line the app draws for a lifting workout: shorter ones stay in the history but do not feed the streak.
MIN_STREAK_SECONDS = 5 * 60


def serialize_practice(session):
    """Same shape as a workout in the history, so every screen can list them together."""
    return {
        'id': str(session.id),
        'started_at': session.started_at.replace(tzinfo=timezone.utc).isoformat(),
        'completed_at': session.completed_at.replace(tzinfo=timezone.utc).isoformat(),
        'duration_seconds': session.duration_seconds,
        'workout_name': SESSION_NAMES[session.session_key],
        'practice_key': session.session_key,
    }


def parse_practice(data):
    key, duration = data.get('session_key'), data.get('duration_seconds')
    if not isinstance(key, str) or key not in SESSION_NAMES or type(duration) is not int or not 1 <= duration <= 7200:
        raise ValueError

    def parse_utc(value):
        timestamp = datetime.fromisoformat(value)
        if timestamp.tzinfo is None:
            raise ValueError
        return timestamp.astimezone(timezone.utc).replace(tzinfo=None)

    start, end = parse_utc(data['started_at']), parse_utc(data['completed_at'])
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    # A couple of seconds of slack: the phone rounds the active time to whole seconds.
    if (end - start).total_seconds() + 2 < duration or end > now + timedelta(minutes=5) or start < now - timedelta(days=90):
        raise ValueError
    return key, duration, start, end


@practices_bp.put('/<uuid:session_id>')
@jwt_required()
def save_practice(session_id):
    """Saves a finished session. Sending the same id again returns the saved one, so the phone can retry."""
    user_id = UUID(get_jwt_identity())
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(message='Os dados da sessão são inválidos.'), 400
    if data.get('owner_id') != str(user_id):
        return jsonify(message='A sessão pertence a outra conta.'), 403
    existing = db.session.get(PracticeSession, (user_id, session_id))
    if existing:
        return jsonify(serialize_practice(existing))
    try:
        key, duration, start, end = parse_practice(data)
    except (KeyError, TypeError, ValueError, OverflowError):
        return jsonify(message='Os dados da sessão são inválidos.'), 400
    if db.session.get(User, user_id) is None:
        return jsonify(message='Conta não encontrada.'), 404

    session = PracticeSession(id=session_id, user_id=user_id, session_key=key,
                              started_at=start, completed_at=end, duration_seconds=duration)
    db.session.add(session)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        session = db.session.get(PracticeSession, (user_id, session_id))
        if session is None:
            raise
        return jsonify(serialize_practice(session))

    result = serialize_practice(session)
    # A session that reaches the server days later does not count as today's.
    finished_on = end.replace(tzinfo=timezone.utc).astimezone(timezone_for(user_id)).date()
    if duration >= MIN_STREAK_SECONDS and finished_on == today_for(user_id):
        try:
            GamificationService.update_streak(user_id, 'workout')
        except Exception:
            db.session.rollback()
            current_app.logger.exception('Could not update the streak after a guided session')
    if duration >= MIN_STREAK_SECONDS:
        from app.modules.community.application import publisher
        publisher.after_activity(user_id)
    return jsonify(result)


@practices_bp.get('')
@jwt_required()
def list_practices():
    days = max(1, min(request.args.get('days', default=91, type=int), 36500))
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    sessions = PracticeSession.query.filter(
        PracticeSession.user_id == UUID(get_jwt_identity()), PracticeSession.started_at >= cutoff,
    ).order_by(PracticeSession.started_at.desc()).limit(1000).all()
    return jsonify([serialize_practice(session) for session in sessions])
