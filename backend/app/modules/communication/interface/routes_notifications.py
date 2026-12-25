from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.modules.communication.domain.notification import Notification
from app.modules.communication.domain.device_token import DeviceToken
from app.shared.extensions import db
from app.shared.utils.timezone import iso_app_clock, now_cuiaba

notifications_bp = Blueprint('notifications', __name__)

MAX_LISTED = 100

@notifications_bp.route('/', methods=['GET'])
@jwt_required()
def get_user_notifications():
    """
    Get all notifications for the current user
    ---
    tags:
      - Notifications
    responses:
      200:
        description: List of notifications
    """
    current_user_id = get_jwt_identity()
    notifications = Notification.query.filter_by(user_id=current_user_id).order_by(Notification.created_at.desc()).limit(MAX_LISTED).all()
    
    return jsonify([
        {
            "id": notification.id,
            "title": notification.title,
            "message": notification.message,
            "type": notification.type,
            "is_read": notification.is_read,
            "created_at": iso_app_clock(notification.created_at),
            "link_type": notification.link_type,
            "link_id": str(notification.link_id) if notification.link_id else None
        } for notification in notifications
    ])

@notifications_bp.route('/unread', methods=['GET'])
@jwt_required()
def get_unread_notifications():
    """
    Get unread notifications for real-time pop-ups
    ---
    tags:
      - Notifications
    responses:
      200:
        description: List of unread notifications
    """
    current_user_id = get_jwt_identity()
    notifications = Notification.query.filter_by(
        user_id=current_user_id,
        is_read=False
    ).order_by(Notification.created_at.desc()).limit(MAX_LISTED).all()
    
    return jsonify([
        {
            "id": notification.id,
            "title": notification.title,
            "message": notification.message,
            "type": notification.type,
            "created_at": iso_app_clock(notification.created_at),
            "link_type": notification.link_type,
            "link_id": str(notification.link_id) if notification.link_id else None
        } for notification in notifications
    ])

@notifications_bp.route('/register-device', methods=['POST'])
@jwt_required()
def register_device_token():
    """
    Register FCM device token
    ---
    tags:
      - Notifications
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - token
            - platform
          properties:
            token:
              type: string
            platform:
              type: string
            device_name:
              type: string
    responses:
      200:
        description: Device registered
    """
    
    current_user_id = get_jwt_identity()
    data = request.get_json(silent=True) or {}
    
    token_str = data.get('token')
    platform = data.get('platform')
    device_name = data.get('device_name')
    subscription = data.get('subscription')  # NEW: for web push
    
    if platform not in ('ios_apns', 'android', 'ios', 'web'):
        return jsonify({"msg": "platform must be ios_apns, android, ios or web"}), 400
    
    if platform == 'web':
        # Web Push: requires subscription object
        keys = subscription.get('keys') if isinstance(subscription, dict) else None
        if not isinstance(keys, dict) or not all((subscription.get('endpoint'), keys.get('p256dh'), keys.get('auth'))):
            return jsonify({"msg": "subscription is required for web platform"}), 400
        
        # Find by user + platform (web users may have multiple browsers)
        existing = DeviceToken.query.filter_by(
            user_id=current_user_id,
            subscription_endpoint=subscription['endpoint']
        ).first()
        
        if existing:
            # Update existing subscription
            existing.is_active = True
            existing.subscription_p256dh = subscription['keys']['p256dh']
            existing.subscription_auth = subscription['keys']['auth']
            existing.updated_at = now_cuiaba()
        else:
            # Create new web subscription
            new_token = DeviceToken(
                user_id=current_user_id,
                platform='web',
                subscription_endpoint=subscription['endpoint'],
                subscription_p256dh=subscription['keys']['p256dh'],
                subscription_auth=subscription['keys']['auth'],
                device_name=device_name or 'Web Browser'
            )
            db.session.add(new_token)
    
    else:
        # Mobile: FCM token (existing logic)
        if not token_str:
            return jsonify({"msg": "token is required for mobile platforms"}), 400
        
        existing = DeviceToken.query.filter_by(token=token_str).first()
        
        if existing:
            # Update existing token
            existing.user_id = current_user_id
            existing.platform = platform
            existing.device_name = device_name
            existing.is_active = True
            existing.updated_at = now_cuiaba()
        else:
            # Create new token
            new_token = DeviceToken(
                user_id=current_user_id,
                token=token_str,
                platform=platform,
                device_name=device_name
            )
            db.session.add(new_token)
    
    db.session.commit()
    
    return jsonify({"msg": "Device registered successfully"}), 200

@notifications_bp.route('/unregister-device', methods=['POST'])
@jwt_required()
def unregister_device_token():
    """
    Stop pushing to this device (call on sign-out)
    ---
    tags:
      - Notifications
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required: [token]
          properties:
            token: {type: string}
    responses:
      200:
        description: Device removed (or it was not registered)
    """
    data = request.get_json(silent=True) or {}
    token_str = data.get('token')
    if not token_str:
        return jsonify({"msg": "token is required"}), 400
    device = DeviceToken.query.filter_by(token=token_str, user_id=get_jwt_identity()).first()
    if device:
        device.is_active = False
        db.session.commit()
    return jsonify({"msg": "Device unregistered"}), 200


@notifications_bp.route('/test-push', methods=['POST'])
@jwt_required()
def send_test_push():
    """
    Send a test push to all of the current user's devices
    ---
    tags:
      - Notifications
    responses:
      200:
        description: Result per device
    """
    from app.modules.communication.application import push_service
    results = push_service.send_to_user(
        get_jwt_identity(), "Teste do Otto", "Se você está vendo isto, as notificações push estão funcionando. 💪",
        {"type": "test", "otto_key": "test"}, category="GENERIC", channel="otto", collapse_id="otto.test")
    return jsonify({
        "ready_platforms": sorted(push_service.ready_platforms()),
        "devices": [{k: r.get(k) for k in ("platform", "success", "error")} for r in results],
    })


@notifications_bp.route('/read-all', methods=['POST'])
@jwt_required()
def mark_all_as_read():
    """Mark every notification of the person as read."""
    updated = Notification.query.filter_by(user_id=get_jwt_identity(), is_read=False).update(
        {'is_read': True}, synchronize_session=False)
    db.session.commit()
    return jsonify({"updated": updated})


@notifications_bp.route('/<uuid:notification_id>/read', methods=['POST'])
@jwt_required()
def mark_notification_as_read(notification_id):
    """
    Mark a specific notification as read
    ---
    tags:
      - Notifications
    parameters:
      - in: path
        name: notification_id
        type: string
        required: true
    responses:
      200:
        description: Notification marked as read
      404:
        description: Notification not found
    """
    current_user_id = get_jwt_identity()
    notification = Notification.query.filter_by(id=notification_id, user_id=current_user_id).first_or_404()
    
    if not notification.is_read:
        notification.is_read = True
        db.session.commit()
        
    return jsonify({"message": "Notification marked as read."})

@notifications_bp.route('/<uuid:notification_id>', methods=['DELETE'])
@jwt_required()
def delete_notification(notification_id):
    """
    Delete a notification
    """
    current_user_id = get_jwt_identity()
    notification = Notification.query.filter_by(id=notification_id, user_id=current_user_id).first_or_404()
    
    db.session.delete(notification)
    db.session.commit()
    
    return jsonify({"message": "Notification deleted"}), 200


# --------------------------------------------------------------------------- Otto's notification agent

def _agent_user():
    from uuid import UUID
    from app.modules.identity.domain.models import User
    try:
        user_id = UUID(get_jwt_identity())
    except (ValueError, TypeError):
        return None
    return db.session.get(User, user_id)


@notifications_bp.route('/agent', methods=['GET'])
@jwt_required()
def get_agent_plan():
    """
    Otto's notification plan for the rest of today
    ---
    tags:
      - Notifications
    description: >
      What Otto would still send today and why, recomputed from the user's data on every call (log water and
      the water reminders that are no longer true disappear). `delivery` is "push" when the server will push
      them; otherwise the phone schedules them as local notifications.
    parameters:
      - in: query
        name: platform
        type: string
        description: The asking device (ios_apns, android); delivery is decided for that device.
    responses:
      200:
        description: Preferences, learned workout time and planned notifications
    """
    from app.modules.communication.application import nudge_agent
    user = _agent_user()
    if not user or not user.is_active:
        return jsonify({"msg": "User not found"}), 404
    platform = request.args.get("platform") or None
    row, state, nudges = nudge_agent.agent_plan(user)
    return jsonify({
        "preferences": row.to_dict(),
        "learned_workout_minutes": state.learned_workout_minutes,
        "delivery": "push" if nudge_agent.push_ready(user.id, platform) else "local",
        "nudges": [n.to_dict() for n in nudges],
    })


@notifications_bp.route('/agent/preferences', methods=['PUT'])
@jwt_required()
def update_agent_preferences():
    """
    Update what Otto may notify about
    ---
    tags:
      - Notifications
    parameters:
      - in: body
        name: body
        schema:
          type: object
          properties:
            enabled: {type: boolean}
            workout: {type: boolean}
            water: {type: boolean}
            nutrition: {type: boolean}
            streak: {type: boolean}
            quiet_start: {type: integer, description: minutes after midnight}
            quiet_end: {type: integer}
            workout_minutes: {type: integer, description: null lets Otto learn the time}
    responses:
      200:
        description: Saved preferences
    """
    from app.modules.communication.domain.notification_preference import NotificationPreference
    user = _agent_user()
    if not user or not user.is_active:
        return jsonify({"msg": "User not found"}), 404
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"msg": "Expected an object"}), 400
    row = NotificationPreference.for_user(user.id)
    for key in ("enabled", "workout", "water", "nutrition", "streak"):
        if key in data:
            if not isinstance(data[key], bool):
                return jsonify({"msg": f"{key} must be a boolean"}), 400
            setattr(row, key, data[key])
    for key in ("quiet_start", "quiet_end"):
        if key in data:
            value = data[key]
            if not isinstance(value, int) or isinstance(value, bool) or not 0 <= value < 24 * 60:
                return jsonify({"msg": f"{key} must be minutes between 0 and 1439"}), 400
            setattr(row, key, value)
    if "workout_minutes" in data:
        value = data["workout_minutes"]
        if value is not None and (not isinstance(value, int) or isinstance(value, bool) or not 0 <= value < 24 * 60):
            return jsonify({"msg": "workout_minutes must be null or minutes between 0 and 1439"}), 400
        row.workout_minutes = value
    if db.session.get(NotificationPreference, row.user_id) is None:
        db.session.add(row)
    db.session.commit()
    return jsonify(row.to_dict())


@notifications_bp.route('/agent/tick', methods=['POST'])
def agent_tick():
    """
    Send the push notifications that came due (cron, every ~30 min)
    ---
    tags:
      - Notifications
    description: Protected by the X-Agent-Secret header (env NUDGE_AGENT_SECRET). Sends nothing until push is configured.
    responses:
      200:
        description: How many were sent
      403:
        description: Wrong or missing secret
    """
    import hmac
    import os
    from app.modules.communication.application import nudge_agent
    secret = os.environ.get("NUDGE_AGENT_SECRET", "")
    given = request.headers.get("X-Agent-Secret", "")
    if not secret or not hmac.compare_digest(secret.encode(), given.encode()):
        return jsonify({"msg": "forbidden"}), 403
    return jsonify({"sent": nudge_agent.tick()})
