"""Every image stored for a club: its photo, the posts and the chat."""
from app.modules.community.domain.models import Activity, DirectMessage, DirectThread
from app.shared.extensions import db


def club_files(club):
    """[(kind, stored value)]; collect before deleting the club, remove after the commit."""
    posts = db.session.query(Activity.image_path).filter_by(group_id=club.id)
    chat = (db.session.query(DirectMessage.image_path)
            .join(DirectThread, DirectThread.id == DirectMessage.thread_id).filter(DirectThread.group_id == club.id))
    files = [('groups', club.profile_picture)] + [('posts', p) for (p,) in posts] + [('messages', p) for (p,) in chat]
    return [(kind, value) for kind, value in files if value]
