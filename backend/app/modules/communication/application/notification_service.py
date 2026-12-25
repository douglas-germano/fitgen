from app.shared.extensions import db
from app.modules.communication.domain.notification import Notification

class NotificationService:
    @staticmethod
    def trigger_notification(user_id, type, title, message, link_type=None, link_id=None, category=None, dedupe=True,
                             channel='default', collapse_id=None, extra_data=None):
        """
        Creates a new notification if a similar one hasn't been sent recently (today).
        Also pushes it to the user's devices (APNs, FCM, Web Push).
        """
        from app.shared.user_timezone import day_window
        from app.shared.utils.timezone import now_cuiaba
        
        # Check for duplicates today to avoid spam (especially for goals)
        start_of_day, _ = day_window(user_id)  # the recipient's day
        
        dedupe_query = Notification.query.filter(
            Notification.user_id == user_id,
            Notification.type == type,
            Notification.title == title,
            Notification.created_at >= start_of_day
        )
        if type == 'social':
            dedupe_query = dedupe_query.filter(Notification.link_type == link_type, Notification.link_id == link_id)
        existing = dedupe_query.first() if dedupe else None
        
        if existing:
            return None # Already notified today
            
        notification = Notification(
            user_id=user_id,
            type=type,
            title=title,
            message=message,
            link_type=link_type,
            link_id=link_id,
            created_at=now_cuiaba()
        )
        
        db.session.add(notification)
        db.session.commit()
        
        # Push to every device: APNs (iPhone), FCM (Android), Web Push (browser).
        try:
            from app.modules.communication.application import push_service
            data = {
                "notification_id": str(notification.id),
                "type": type,
                "link_type": link_type or "",
                "link_id": str(link_id) if link_id else "",
                **(extra_data or {}),
            }
            push_service.send_to_user(user_id, title, message, data, category=category, channel=channel,
                                      collapse_id=collapse_id)
        except Exception as e:  # noqa: BLE001 - the in-app notification is already saved
            import logging
            logging.getLogger(__name__).warning("push failed (notification still saved): %s", e)

        return notification

    @staticmethod
    def broadcast_notification(title, message, type='system'):
        """
        Sends a notification, in the app and as push, to every active account.
        """
        from app.modules.identity.domain.models import User
        from app.shared.utils.timezone import now_cuiaba

        ids = [uid for (uid,) in db.session.query(User.id).filter(User.is_active.is_(True), User.deleted_at.is_(None))]
        now = now_cuiaba()
        db.session.add_all([Notification(user_id=uid, type=type, title=title, message=message, created_at=now) for uid in ids])
        db.session.commit()
        NotificationService._push_in_background(ids, title, message, type)
        return len(ids)

    @staticmethod
    def _push_in_background(ids, title, message, type):
        """The admin's request ends right away; the phones get theirs one by one."""
        import logging
        import threading
        from flask import current_app
        from app.modules.communication.application import push_service
        app = current_app._get_current_object()

        def run():
            with app.app_context():
                for uid in ids:
                    try:
                        push_service.send_to_user(uid, title, message, {"type": type})
                    except Exception as exc:  # noqa: BLE001 - one phone must not stop the others
                        db.session.rollback()
                        logging.getLogger(__name__).warning("broadcast push failed: %s", exc)
        threading.Thread(target=run, name='broadcast-push', daemon=True).start()
