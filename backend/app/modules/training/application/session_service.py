"""Starting and finishing a workout. The app's player and Otto both use this, so the rules are the same."""
import logging
from datetime import timedelta

from app.modules.identity.domain.models import User
from app.modules.training.domain.models import WorkoutDay, WorkoutSession
from app.shared.extensions import db
from app.shared.user_timezone import timezone_for
from app.shared.utils.timezone import local_date, now_cuiaba, today_in, utc_to_app_clock

log = logging.getLogger(__name__)

# Somebody who closes the app without finishing: the workout ends shortly after the last set, not the next morning.
FORGOTTEN_AFTER = timedelta(hours=1)
AFTER_LAST_SET = timedelta(minutes=5)
MAX_DURATION = timedelta(hours=6)
STRENGTH_MET = 6.0


def start_session(user_id, workout_day_id):
    """(session, created). created is False when a workout was already open; (None, False) if the day isn't theirs."""
    # Serialize starts for the same user, including starts on different workout days.
    User.query.filter_by(id=user_id).with_for_update().one()
    day = WorkoutDay.query.filter_by(id=workout_day_id, user_id=user_id).with_for_update().first()
    if not day:
        return None, False
    active = WorkoutSession.query.filter_by(user_id=user_id, status='in_progress').first()
    if active:
        return active, False
    session = WorkoutSession(user_id=user_id, workout_day_id=day.id, started_at=now_cuiaba(), status='in_progress')
    db.session.add(session)
    db.session.commit()
    return session, True


def _finished_at(session, sets, now):
    last_set = max((utc_to_app_clock(item.created_at) for item in sets if item.created_at), default=None)
    end = now
    if last_set and now - last_set > FORGOTTEN_AFTER:
        end = last_set + AFTER_LAST_SET
    return max(session.started_at, min(end, now, session.started_at + MAX_DURATION))


def finish_session(user_id, session, notes=None):
    """Closes an open workout. Returns False when no set was logged: nothing was trained, so nothing is recorded."""
    sets = [item for item in session.logs if item.completed]
    if not sets:
        session.status = 'cancelled'
        session.completed_at = now_cuiaba()
        db.session.commit()
        return False

    session.status = 'completed'
    session.completed_at = _finished_at(session, sets, now_cuiaba())
    session.notes = notes
    session.total_duration_seconds = int((session.completed_at - session.started_at).total_seconds())
    user = db.session.get(User, user_id)
    weight = user.profile.current_weight_kg if user and user.profile else None
    minutes = session.total_duration_seconds / 60
    session.calories_burned = round(STRENGTH_MET * weight * minutes / 60 if weight else minutes * 5, 1)
    db.session.commit()

    celebrate(user_id, session.completed_at)
    # Community: share the workout (respects the user's privacy settings) and update challenges.
    from app.modules.community.application import publisher
    publisher.on_workout_finished(user_id, session)
    publisher.after_activity(user_id)
    return True


def celebrate(user_id, completed_at):
    """XP, streak and achievements for something trained today (app clock). Never undoes the saved workout."""
    from app.modules.gamification.application.service import GamificationService
    try:
        tz = timezone_for(user_id)
        if local_date(completed_at, tz) == today_in(tz):
            GamificationService.handle_activity(user_id, 'workout_finish')
        else:
            GamificationService.check_achievements(user_id)
    except Exception:  # noqa: BLE001
        db.session.rollback()
        log.exception('gamification failed after a workout')
