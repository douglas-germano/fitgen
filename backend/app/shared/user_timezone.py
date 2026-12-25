"""Whose day is it: the timezone each person's calendar follows.

The app sends the phone's timezone in `X-Timezone` on every request. It rules that request and is saved on the
user when it changes, because reminders, clubs and anything else running without that phone need it too.
Order: this request's header (for the person making it) > the saved one > Brasília, which is what app versions
that send no header have always had.
"""
import logging
import uuid
from datetime import timedelta

from flask import has_request_context, request
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from app.shared.extensions import db
from app.shared.utils.timezone import BRT_TZ, day_bounds, parse_timezone, today_in

log = logging.getLogger(__name__)

HEADER = 'X-Timezone'


def _as_uuid(value):
    return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))


def _from_request():
    """(user id, tzinfo) of the signed-in person's phone, when this request says it."""
    if not has_request_context():
        return None, None
    tz = parse_timezone(request.headers.get(HEADER))
    if tz is None:
        return None, None
    try:
        verify_jwt_in_request(optional=True)
        identity = get_jwt_identity()
        return (_as_uuid(identity), tz) if identity else (None, None)
    except Exception:  # noqa: BLE001 - bad/expired token: the route's own @jwt_required answers 401
        return None, None


def timezones_for(user_ids):
    """{user_id: tzinfo} in one query."""
    from app.modules.identity.domain.models import User
    ids = {_as_uuid(i) for i in user_ids}
    if not ids:
        return {}
    me, mine = _from_request()
    others = ids - {me}
    saved = dict(db.session.query(User.id, User.timezone).filter(User.id.in_(others)).all()) if others else {}
    return {uid: mine if uid == me else parse_timezone(saved.get(uid)) or BRT_TZ for uid in ids}


def timezone_for(user_id):
    uid = _as_uuid(user_id)
    return timezones_for([uid])[uid]


def today_for(user_id):
    return today_in(timezone_for(user_id))


def day_window(user_id, days=1):
    """App-clock [start, end) of the person's last `days` calendar days, today included."""
    tz = timezone_for(user_id)
    today = today_in(tz)
    return day_bounds(today - timedelta(days=days - 1), today, tz)


def init_user_timezone(app):
    @app.before_request
    def remember_timezone():
        """Save the phone's timezone when it changed (first run, a trip). Never fails the request."""
        if request.method == 'OPTIONS':
            return
        user_id, tz = _from_request()
        if tz is None:
            return
        from app.modules.identity.domain.models import User
        name = request.headers[HEADER]
        try:
            # updated_at stays: the person did not edit their account.
            changed = User.query.filter(User.id == user_id, User.timezone.is_distinct_from(name)).update(
                {'timezone': name, 'updated_at': User.updated_at}, synchronize_session=False)
            if changed:
                db.session.commit()
        except Exception as exc:  # noqa: BLE001
            db.session.rollback()
            log.warning('could not save timezone: %s', exc)
