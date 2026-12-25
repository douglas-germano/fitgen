from pywebpush import webpush, WebPushException
import json
import logging
import os

log = logging.getLogger(__name__)

class WebPushService:
    
    @staticmethod
    def send_notification(subscription, title, body, data=None):
        """
        Send web push notification to browser
        
        Args:
            subscription: dict with endpoint, keys (p256dh, auth)
            title: Notification title
            body: Notification body/message
            data: Optional dict with custom data
            
        Returns:
            dict with success status
        """
        
        vapid_private_key_file = os.getenv('VAPID_PRIVATE_KEY_FILE')
        vapid_private_key = os.getenv('VAPID_PRIVATE_KEY')
        vapid_subject = os.getenv('VAPID_SUBJECT', 'mailto:suporte@fitgen.pro')
        
        #  Try to load from file first, then env var
        if vapid_private_key_file and os.path.exists(vapid_private_key_file):
            with open(vapid_private_key_file, 'r') as f:
                vapid_private_key = f.read()
        
        if not vapid_private_key:
            return {"success": False, "error": "VAPID keys not configured"}
        
        vapid_claims = {"sub": vapid_subject}
        
        payload = json.dumps({
            "title": title,
            "body": body,
            "data": data or {},
            "icon": "/icon-192.png",
            "badge": "/badge.png"
        })
        
        try:
            webpush(
                subscription_info=subscription,
                data=payload,
                vapid_private_key=vapid_private_key,
                vapid_claims=vapid_claims
            )
            return {"success": True}
            
        except WebPushException as e:
            status_code = e.response.status_code if e.response is not None else None
            log.warning("web push failed (status %s)", status_code)
            
            # 404 or 410 means subscription is invalid/expired
            should_delete = status_code in [404, 410]
            
            return {
                "success": False, 
                "error": str(e),
                "should_delete": should_delete
            }
        except Exception as e:
            log.warning("web push failed: %s", type(e).__name__)
            return {"success": False, "error": str(e)}
