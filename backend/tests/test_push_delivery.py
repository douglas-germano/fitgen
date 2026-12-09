"""Push delivery for Otto: FCM payload for Android, per-device delivery decision, tick and device unregister."""
import os
os.environ.setdefault('SECRET_KEY', 'isolated-test-secret-key')
os.environ.setdefault('JWT_SECRET_KEY', 'isolated-test-jwt-secret-key-32-chars')
os.environ.setdefault('DATABASE_URL', 'sqlite://')
import json
import sys
import types
import unittest
from datetime import datetime
from unittest.mock import patch

MONDAY_9 = datetime(2026, 12, 7, 9, 0)
MONDAY_1005 = datetime(2026, 12, 7, 10, 5)


class FcmPayload(unittest.TestCase):
    def test_data_only_message_that_expo_can_draw_with_actions(self):
        from app.modules.communication.application import fcm_service

        sent = []
        messaging = types.SimpleNamespace(
            Message=lambda **kw: kw,
            AndroidConfig=lambda **kw: kw,
            UnregisteredError=type("UnregisteredError", (Exception,), {}),
            SenderIdMismatchError=type("SenderIdMismatchError", (Exception,), {}),
            send=lambda message: sent.append(message) or "projects/x/messages/1",
        )
        firebase = types.ModuleType("firebase_admin")
        firebase.messaging = messaging
        with patch.dict(sys.modules, {"firebase_admin": firebase, "firebase_admin.messaging": messaging}), \
                patch.dict(fcm_service._state, {"ready": True}):
            result = fcm_service.FCMService.send("tok", "Um copo agora?", "Faltam 2 L", {"otto_key": "water-10", "empty": ""},
                                                 category="WATER", channel="otto", collapse_key="otto.water-10")
        self.assertTrue(result["success"])
        message = sent[0]
        self.assertNotIn("notification", message)  # a notification block would lose the action buttons
        data = message["data"]
        self.assertEqual((data["title"], data["message"], data["channelId"], data["categoryId"]),
                         ("Um copo agora?", "Faltam 2 L", "otto", "WATER"))
        self.assertEqual(json.loads(data["body"]), {"otto_key": "water-10"})
        self.assertTrue(all(isinstance(v, str) for v in data.values()))
        self.assertEqual(message["android"]["priority"], "high")

    def test_unconfigured_is_inert(self):
        from app.modules.communication.application import fcm_service
        with patch.dict(fcm_service._state, {"ready": False}):
            self.assertEqual(fcm_service.FCMService.send("tok", "t", "b")["error"], "fcm_not_configured")


class PushFlow(unittest.TestCase):
    def test_android_gets_otto_by_push_and_iphone_keeps_local(self):
        from importlib import import_module

        from alembic.operations import Operations
        from alembic.runtime.migration import MigrationContext
        from flask import Flask
        from flask_jwt_extended import JWTManager, create_access_token

        from app.modules.communication.application import nudge_agent
        from app.modules.communication.domain.device_token import DeviceToken
        from app.modules.communication.domain.notification import Notification
        from app.modules.communication.interface.routes_notifications import notifications_bp
        from app.modules.identity.domain.models import User
        from app.shared import model_registry  # noqa: F401
        from app.shared.extensions import db

        api = Flask(__name__)
        api.config.update(SQLALCHEMY_DATABASE_URI="sqlite://",
                          JWT_SECRET_KEY="isolated-push-flow-secret-key-32", TESTING=True)
        db.init_app(api)
        JWTManager(api)
        api.register_blueprint(notifications_bp, url_prefix="/notifications")
        fcm_calls = []

        def fake_fcm(token, title, body, data=None, category=None, channel="default", collapse_key=None):
            fcm_calls.append({"token": token, "title": title, "data": data, "category": category,
                              "channel": channel, "collapse_key": collapse_key})
            return {"success": True}

        clock = patch("app.shared.utils.timezone.now_cuiaba", return_value=MONDAY_9)
        with api.app_context(), clock as now, \
                patch.dict(os.environ, {"NUDGE_PUSH_ENABLED": "1", "NUDGE_AI_COPY_ENABLED": "0"}), \
                patch("app.modules.communication.application.push_service.ready_platforms",
                      return_value={"android", "ios"}), \
                patch("app.modules.communication.application.fcm_service.FCMService.send", side_effect=fake_fcm):
            self.addCleanup(db.engine.dispose)
            tables = ["users", "workout_plans", "workout_days", "workout_sessions", "outdoor_sessions",
                      "hydration_goals", "hydration_logs", "meals", "diet_plans", "user_streaks", "subscriptions",
                      "device_tokens", "notifications"]
            db.metadata.create_all(db.engine, tables=[db.metadata.tables[name] for name in tables])
            with db.engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
                import_module("migrations.versions.0006_notification_agent").upgrade()
                import_module("migrations.versions.0007_otto_reminders_default_on").upgrade()
            user = User(name="Ana Teste", email="push@test.invalid")
            db.session.add(user)
            db.session.commit()
            client = api.test_client()
            headers = {"Authorization": "Bearer " + create_access_token(identity=str(user.id))}

            self.assertEqual(client.post("/notifications/register-device", headers=headers,
                                         json={"token": "x", "platform": "symbian"}).status_code, 400)
            for token, platform in (("fcm-token", "android"), ("apns-token", "ios_apns")):
                r = client.post("/notifications/register-device", headers=headers,
                                json={"token": token, "platform": platform})
                self.assertEqual(r.status_code, 200)
            client.put("/notifications/agent/preferences", headers=headers, json={"enabled": True})

            # FCM is ready, APNs isn't: Android receives push, the iPhone keeps scheduling locally.
            self.assertEqual(client.get("/notifications/agent?platform=android", headers=headers).json["delivery"], "push")
            self.assertEqual(client.get("/notifications/agent?platform=ios_apns", headers=headers).json["delivery"], "local")

            now.return_value = MONDAY_1005
            self.assertEqual(nudge_agent.tick(), 1)
            call = next(c for c in fcm_calls if c["token"] == "fcm-token")
            self.assertEqual((call["category"], call["channel"], call["collapse_key"]), ("WATER", "otto", "otto.water-10"))
            self.assertEqual(call["data"]["otto_key"], "water-10")
            self.assertEqual(Notification.query.filter_by(link_type="nudge:water-10").count(), 1)

            # Running again (another worker, a later tick) never repeats it.
            self.assertEqual(nudge_agent.tick(), 0)

            # Sign-out on the Android phone stops pushes to it.
            self.assertEqual(client.post("/notifications/unregister-device", headers=headers,
                                         json={"token": "fcm-token"}).status_code, 200)
            self.assertFalse(DeviceToken.query.filter_by(token="fcm-token").one().is_active)
            self.assertEqual(client.get("/notifications/agent?platform=android", headers=headers).json["delivery"], "local")


if __name__ == '__main__':
    unittest.main()
