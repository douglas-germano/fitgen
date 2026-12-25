"""Which sessions (JWTs) still count.

A token dies when its account is gone, deactivated or suspended, or when it was issued before
`users.sessions_valid_from`, which moves on every password change and reset.
"""
import uuid
from datetime import datetime, timezone

from flask import g

from app.shared.extensions import db


def is_revoked(payload) -> bool:
    """Checked on every verified token; several checks in one request share the answer."""
    seen = g.setdefault('session_checks', {})
    jti = payload.get('jti')
    if jti not in seen:
        seen[jti] = _is_revoked(payload)
    return seen[jti]


def _is_revoked(payload) -> bool:
    from app.modules.identity.domain.models import User
    try:
        user_id = uuid.UUID(str(payload.get('sub')))
    except ValueError:
        return True
    row = db.session.query(User.is_active, User.subscription_status, User.sessions_valid_from).filter(User.id == user_id).first()
    if row is None or not row.is_active or row.subscription_status == 'suspended':
        return True
    if row.sessions_valid_from is None:
        return False
    # `iat` counts whole seconds
    return payload.get('iat', 0) < int(row.sessions_valid_from.replace(tzinfo=timezone.utc).timestamp())


def end_sessions(user) -> None:
    """Signs the account out everywhere; tokens issued from now on are good. Does not commit."""
    user.sessions_valid_from = datetime.utcnow().replace(microsecond=0)
