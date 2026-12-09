"""One place that sends a push to every device of a user, whatever the platform.

Device platforms (device_tokens.platform):
    ios_apns  native iPhone app (SwiftUI)        -> APNs
    android   Android app (Expo)                  -> FCM
    ios       legacy iPhone builds with FCM tokens -> FCM
    web       browser / PWA                       -> Web Push
"""
from __future__ import annotations

import logging

log = logging.getLogger(__name__)

APNS = "ios_apns"
FCM_PLATFORMS = ("android", "ios")


def ready_platforms() -> set[str]:
    """Native platforms the server can push to right now (providers configured)."""
    from app.modules.communication.application.apns_service import ApnsService
    from app.modules.communication.application.fcm_service import FCMService
    ready = set()
    if ApnsService.configured():
        ready.add(APNS)
    if FCMService.configured():
        ready.update(FCM_PLATFORMS)
    return ready


def send_to_user(user_id, title: str, body: str, data: dict | None = None, *, category: str | None = None,
                 channel: str = "default", collapse_id: str | None = None,
                 platforms: set[str] | None = None) -> list[dict]:
    """Pushes to the user's active devices (optionally only `platforms`). Dead tokens are deactivated."""
    from app.modules.communication.application.apns_service import ApnsService
    from app.modules.communication.application.fcm_service import FCMService
    from app.modules.communication.application.web_push_service import WebPushService
    from app.modules.communication.domain.device_token import DeviceToken
    from app.shared.extensions import db

    data = {k: ("" if v is None else str(v)) for k, v in (data or {}).items()}
    if category:
        data.setdefault("category", category)
    devices = DeviceToken.query.filter_by(user_id=str(user_id), is_active=True).all()
    results = []
    for device in devices:
        if platforms is not None and device.platform not in platforms:
            continue
        if device.platform == APNS and device.token:
            result = ApnsService.send(device.token, title, body, data, category=category, collapse_id=collapse_id)
        elif device.platform in FCM_PLATFORMS and device.token:
            result = FCMService.send(device.token, title, body, data, category=category, channel=channel,
                                     collapse_key=collapse_id)
        elif device.platform == "web" and device.subscription_endpoint:
            subscription = {"endpoint": device.subscription_endpoint,
                            "keys": {"p256dh": device.subscription_p256dh, "auth": device.subscription_auth}}
            result = WebPushService.send_notification(subscription, title, body, data)
        else:
            continue
        if result.get("should_delete"):
            device.is_active = False
        results.append({"device_id": device.id, "platform": device.platform, **result})
    if any(r.get("should_delete") for r in results):
        db.session.commit()
    sent = sum(1 for r in results if r.get("success"))
    if results:
        log.info("push to user %s: %d/%d delivered", user_id, sent, len(results))
    return results
