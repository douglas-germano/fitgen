"""Erases an account and everything that belongs to it (LGPD, App Store 5.1.1(v), Google Play)."""
import logging

from sqlalchemy import delete, or_, select, update

from app.shared import storage
from app.shared.extensions import db

log = logging.getLogger(__name__)


class DeletionBlocked(Exception):
    """Something outside our database must be settled first; the message is for the person."""


def _owned_files(user):
    """[(kind, stored value)] of the person's images, collected before the rows go away."""
    from app.modules.analytics.domain.progress_photo import ProgressPhoto
    from app.modules.community.domain.models import Activity, DirectMessage
    files = [('avatars', user.profile_picture)]
    files += [('progress-photos', key) for (key,) in db.session.query(ProgressPhoto.storage_key).filter_by(user_id=user.id)]
    files += [('posts', path) for (path,) in db.session.query(Activity.image_path).filter_by(user_id=user.id)]
    files += [('messages', path) for (path,) in db.session.query(DirectMessage.image_path).filter_by(sender_id=user.id)]
    return [(kind, value) for kind, value in files if value]


def _hand_over_clubs(user):
    """Clubs go on without the person; a club with nobody else goes away. Returns the files to remove."""
    from app.modules.community.application.club_files import club_files
    from app.modules.community.domain.models import CommunityGroup, GroupMember
    files = []
    mine = select(GroupMember.group_id).where(GroupMember.user_id == user.id)
    for club in CommunityGroup.query.filter(or_(CommunityGroup.owner_id == user.id, CommunityGroup.id.in_(mine))).all():
        others = sorted((m for m in club.members if m.user_id != user.id), key=lambda m: m.joined_at)
        if not others:
            files += club_files(club)
            db.session.delete(club)
            continue
        heir = next((m for m in others if m.role == 'admin'), others[0])
        heir.role = 'admin'
        if club.owner_id == user.id:
            club.owner_id = heir.user_id
    db.session.flush()
    return files


def _delete_rows(user_id):
    """Deletes every row that points to the user, children first.

    Reads the foreign keys from the models, so a new table is covered without touching this file.
    Rows that merely mention the person (a nullable link, e.g. the admin who answered a feedback) stay.
    """
    from app.modules.identity.domain.models import User
    tables = list(reversed(db.metadata.sorted_tables))
    links = [(table, column) for table in tables for column in table.columns
             if any(fk.column is User.__table__.c.id for fk in column.foreign_keys)]
    for table, column in links:
        if column.nullable and column.name != 'user_id' and table.name != 'community_dm_threads':
            db.session.execute(update(table).where(column == user_id).values({column.name: None}))
    for table, column in links:
        if not column.nullable or table.name == 'community_dm_threads':
            db.session.execute(delete(table).where(column == user_id))


def delete_account(user) -> None:
    """Commits. Raises DeletionBlocked (nothing is erased) when the card subscription can't be cancelled."""
    from app.modules.community.domain.models import Report
    from app.modules.identity.application.stripe_billing import cancel_for_deletion
    from app.modules.identity.domain.audit_log import AuditLog
    from app.modules.identity.domain.models import User

    user_id = user.id
    try:
        cancel_for_deletion(user)
    except Exception as exc:  # noqa: BLE001 - never leave someone without an account being charged
        db.session.rollback()
        log.exception('account deletion stopped: could not cancel the subscription of %s', user_id)
        raise DeletionBlocked('Não conseguimos cancelar sua assinatura agora, então nada foi apagado. '
                              'Tente de novo em alguns minutos ou escreva para suporte@fitgen.pro.') from exc
    try:
        files = _owned_files(user) + _hand_over_clubs(user)
        AuditLog.query.filter_by(user_id=user_id).update({'user_email': 'conta excluída', 'user_id': None}, synchronize_session=False)
        Report.query.filter_by(target_type='user', target_id=user_id).delete(synchronize_session=False)
        db.session.flush()
        db.session.expunge_all()
        _delete_rows(user_id)
        db.session.execute(delete(User.__table__).where(User.__table__.c.id == user_id))
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise
    for kind, value in files:  # only once the rows are really gone
        storage.remove(kind, value)
    log.info('account %s deleted', user_id)
