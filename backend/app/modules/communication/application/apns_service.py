"""Apple Push Notification service (APNs), token-based auth, for the native iOS app.

Inert until configured. Needs a paid Apple Developer account:
    APNS_KEY_ID       key id of the .p8 auth key (Keys > Apple Push Notifications service)
    APNS_TEAM_ID      Apple team id
    APNS_AUTH_KEY     the .p8 file contents (PEM, newlines kept or written as \\n)
    APNS_TOPIC        bundle id (default com.douglas.fitgen)
    APNS_SANDBOX      true for development builds (default false)
"""
from __future__ import annotations

import logging
import os
import time

log = logging.getLogger(__name__)

_token_cache: dict = {"value": None, "at": 0.0}


class ApnsService:
    @staticmethod
    def configured() -> bool:
        return all(os.environ.get(k) for k in ("APNS_KEY_ID", "APNS_TEAM_ID", "APNS_AUTH_KEY"))

    @staticmethod
    def _jwt() -> str:
        # Apple accepts a provider token for up to an hour and rejects refreshing more than every 20 min.
        if _token_cache["value"] and time.time() - _token_cache["at"] < 40 * 60:
            return _token_cache["value"]
        import jwt
        key = os.environ["APNS_AUTH_KEY"].replace("\\n", "\n")
        token = jwt.encode({"iss": os.environ["APNS_TEAM_ID"], "iat": int(time.time())}, key,
                           algorithm="ES256", headers={"kid": os.environ["APNS_KEY_ID"]})
        _token_cache.update(value=token, at=time.time())
        return token

    @staticmethod
    def send(device_token: str, title: str, body: str, data: dict | None = None, category: str | None = None,
             collapse_id: str | None = None) -> dict:
        """Sends one alert. Returns {"success": bool, "should_delete": bool, ...}."""
        if not ApnsService.configured():
            return {"success": False, "error": "apns_not_configured"}
        import httpx
        sandbox = os.environ.get("APNS_SANDBOX", "false").lower() in ("1", "true", "yes")
        host = "https://api.sandbox.push.apple.com" if sandbox else "https://api.push.apple.com"
        aps = {"alert": {"title": title, "body": body}, "sound": "default"}
        if category:
            aps["category"] = category
        payload = {"aps": aps, **(data or {})}
        headers = {
            "authorization": f"bearer {ApnsService._jwt()}",
            "apns-topic": os.environ.get("APNS_TOPIC", "com.douglas.fitgen"),
            "apns-push-type": "alert",
            "apns-priority": "10",
        }
        if collapse_id:
            # A newer notification with the same id replaces the old one on the lock screen.
            headers["apns-collapse-id"] = collapse_id[:64]
        try:
            with httpx.Client(http2=True, timeout=10) as client:
                r = client.post(f"{host}/3/device/{device_token}", json=payload, headers=headers)
        except Exception as e:  # noqa: BLE001
            log.warning("APNs send failed: %s", e)
            return {"success": False, "error": str(e)}
        if r.status_code == 200:
            return {"success": True}
        reason = ""
        try:
            reason = r.json().get("reason", "")
        except ValueError:
            pass
        # 410 Unregistered / BadDeviceToken: the token is dead, stop using it.
        return {"success": False, "error": reason or str(r.status_code),
                "should_delete": r.status_code == 410 or reason in ("BadDeviceToken", "Unregistered")}
