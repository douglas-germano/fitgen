"""Per-user settings for Otto's notification agent, plus the day's AI-written copy cache."""
from datetime import datetime

from sqlalchemy.dialects.postgresql import UUID

from app.shared.extensions import db


class NotificationPreference(db.Model):
    __tablename__ = 'notification_preferences'

    user_id = db.Column(UUID(as_uuid=True), db.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    enabled = db.Column(db.Boolean, nullable=False, default=True)  # on by default
    workout = db.Column(db.Boolean, nullable=False, default=True)
    water = db.Column(db.Boolean, nullable=False, default=True)
    nutrition = db.Column(db.Boolean, nullable=False, default=True)
    streak = db.Column(db.Boolean, nullable=False, default=True)
    # Minutes after midnight (local time). No notifications inside [quiet_start, quiet_end).
    quiet_start = db.Column(db.Integer, nullable=False, default=22 * 60)
    quiet_end = db.Column(db.Integer, nullable=False, default=7 * 60)
    # Fixed workout reminder time; None lets Otto use the time the user usually trains.
    workout_minutes = db.Column(db.Integer, nullable=True)
    # Otto's copy for one day: {"workout": {"title": .., "body": ..}, ...}
    voice_day = db.Column(db.Date, nullable=True)
    voice = db.Column(db.JSON, nullable=True)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            "enabled": self.enabled,
            "workout": self.workout,
            "water": self.water,
            "nutrition": self.nutrition,
            "streak": self.streak,
            "quiet_start": self.quiet_start,
            "quiet_end": self.quiet_end,
            "workout_minutes": self.workout_minutes,
        }

    @staticmethod
    def for_user(user_id):
        """The stored row, or an unsaved one with the defaults."""
        pref = db.session.get(NotificationPreference, user_id)
        if pref is None:
            pref = NotificationPreference(user_id=user_id, enabled=True, workout=True, water=True, nutrition=True,
                                          streak=True, quiet_start=22 * 60, quiet_end=7 * 60)
        return pref
