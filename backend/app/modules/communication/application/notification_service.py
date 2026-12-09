from app.shared.extensions import db
from app.modules.communication.domain.notification import Notification
from datetime import datetime

class NotificationService:
    @staticmethod
    def trigger_notification(user_id, type, title, message, link_type=None, link_id=None, category=None, dedupe=True,
                             channel='default', collapse_id=None, extra_data=None):
        """
        Creates a new notification if a similar one hasn't been sent recently (today).
        Also pushes it to the user's devices (APNs, FCM, Web Push).
        """
        from app.shared.utils.timezone import now_cuiaba, get_today_cuiaba
        
        # Check for duplicates today to avoid spam (especially for goals)
        today = get_today_cuiaba()
        start_of_day = datetime.combine(today, datetime.min.time())
        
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
        Sends a notification to ALL users.
        """
        from app.modules.identity.domain.models import User
        from app.shared.utils.timezone import now_cuiaba
        
        users = User.query.all()
        
        count = 0
        for user in users:
            n = Notification(
                user_id=user.id,
                type=type,
                title=title,
                message=message,
                created_at=now_cuiaba()
            )
            db.session.add(n)
            count += 1
            
        db.session.commit()
        return count
