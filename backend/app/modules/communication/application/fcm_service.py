"""Firebase Cloud Messaging (FCM) for the Android app (Expo, expo-notifications).

Inert until configured. Credentials, first match wins:
    FIREBASE_CREDENTIALS_JSON   the service-account JSON itself (raw, or base64 of it) — easiest on Railway
    FIREBASE_CREDENTIALS_PATH   path to the service-account file (default /app/firebase-credentials.json)

Messages go out data-only. expo-notifications then builds the notification itself from the data keys
(`title`, `message`, `channelId`, `categoryId`, `body` = JSON payload for the app), which is what lets
Android show the same action buttons as the iPhone ("+250 ml", "Adiar 1h"). A message with a
`notification` block would be drawn by the system tray and lose the buttons.
"""
from __future__ import annotations

import base64
import json
import logging
import os

log = logging.getLogger(__name__)

_state: dict = {"ready": None}


def _credentials_info() -> dict | str | None:
    raw = (os.environ.get("FIREBASE_CREDENTIALS_JSON") or "").strip()
    if raw:
        if not raw.startswith("{"):
            try:
                raw = base64.b64decode(raw).decode()
            except Exception:  # noqa: BLE001
                log.warning("FIREBASE_CREDENTIALS_JSON is neither JSON nor base64 JSON")
                return None
        try:
            return json.loads(raw)
        except ValueError:
            log.warning("FIREBASE_CREDENTIALS_JSON is not valid JSON")
            return None
    path = os.environ.get("FIREBASE_CREDENTIALS_PATH", "/app/firebase-credentials.json")
    return path if os.path.exists(path) else None


class FCMService:
    @staticmethod
    def configured() -> bool:
        return FCMService._init()

    @staticmethod
    def _init() -> bool:
        if _state["ready"] is not None:
            return _state["ready"]
        info = _credentials_info()
        if info is None:
            _state["ready"] = False
            return False
        try:
            import firebase_admin
            from firebase_admin import credentials
            if not firebase_admin._apps:
                firebase_admin.initialize_app(credentials.Certificate(info))
            _state["ready"] = True
        except Exception as e:  # noqa: BLE001
            log.warning("Firebase initialization failed: %s", e)
            _state["ready"] = False
        return _state["ready"]

    @staticmethod
    def send(token: str, title: str, body: str, data: dict | None = None, category: str | None = None,
             channel: str = "default", collapse_key: str | None = None) -> dict:
        """Sends one notification. Returns {"success": bool, "should_delete": bool, ...}."""
        if not FCMService._init():
            return {"success": False, "error": "fcm_not_configured"}
        from firebase_admin import messaging

        payload = {k: v for k, v in (data or {}).items() if v not in (None, "")}
        fields = {
            "title": title,
            "message": body,
            "channelId": channel,
            "body": json.dumps(payload, default=str),
        }
        if category:
            fields["categoryId"] = category
        message = messaging.Message(
            data=fields,
            token=token,
            android=messaging.AndroidConfig(priority="high", ttl=6 * 3600, collapse_key=collapse_key),
        )
        try:
            message_id = messaging.send(message)
            return {"success": True, "message_id": message_id}
        except (messaging.UnregisteredError, messaging.SenderIdMismatchError):
            return {"success": False, "error": "unregistered", "should_delete": True}
        except Exception as e:  # noqa: BLE001
            # INVALID_ARGUMENT on a malformed/old token also means the token is useless.
            text = str(e)
            dead = "registration-token-not-registered" in text or "not a valid FCM registration token" in text
            log.warning("FCM send failed: %s", text)
            return {"success": False, "error": text, "should_delete": dead}

    # Kept for older callers.
    @staticmethod
    def send_notification(token, title, body, data=None):
        return FCMService.send(token, title, body, data)
