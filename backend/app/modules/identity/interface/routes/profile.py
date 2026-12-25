from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.shared import storage
from app.shared.extensions import db, limiter
from app.shared.images import ImageError, square_photo
from app.shared.subscription_access import access_payload
from app.shared.user_timezone import today_for
from app.shared.validation import text
from app.modules.analytics.application.metrics_service import MetricsService
from app.modules.analytics.domain.metrics_calculator import refresh_energy
from app.modules.identity.application.account_deletion import DeletionBlocked, delete_account
from app.modules.identity.application.profile_rules import current_age, profile_changes
from app.modules.identity.domain.models import User, UserProfile
from werkzeug.security import check_password_hash

profile_bp = Blueprint('profile', __name__)

PROFILE_PICS_DIR = 'uploads/profile_pics'
MAX_PROFILE_IMAGE_BYTES = 10 * 1024 * 1024


def _image_extension(data: bytes):
    """Image format from magic bytes; None for anything we don't store."""
    if data.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png'
    if data[:6] in (b'GIF87a', b'GIF89a'):
        return 'gif'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'webp'
    return None

@profile_bp.route('/me', methods=['GET'])
@jwt_required()
def get_profile():
    """
    Get user profile
    ---
    tags:
      - Profile
    responses:
      200:
        description: User profile data
      404:
        description: User not found
    """
    user_id = get_jwt_identity()
    user = User.query.get(user_id)
    
    if not user:
        return jsonify({"msg": "User not found"}), 404
        
    profile = user.profile
    
    # basic user info
    user_data = {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        **access_payload(user),
        "onboarding_completed": user.onboarding_completed,
        "profile_picture": storage.display_value(user.profile_picture),
        "has_password": bool(user.password_hash)  # tells the app how to confirm deleting the account
    }
    
    # profile details
    profile_data = {}
    if profile:
        profile_data = {
            "onboarding_answers": profile.onboarding_answers or {},
            "experience_level": profile.experience_level,
            "age": current_age(profile, today_for(user_id)),
            "gender": profile.gender,
            "height_cm": profile.height_cm,
            "current_weight_kg": profile.current_weight_kg,
            "target_weight_kg": profile.target_weight_kg,
            "activity_level": profile.activity_level,
            "fitness_goal": profile.fitness_goal,
            "available_days": profile.available_days,
            "workout_duration_minutes": profile.workout_duration_minutes,
            "equipment_available": profile.equipment_available,
            "injuries_limitations": profile.injuries_limitations,
            "dietary_restrictions": profile.dietary_restrictions,
            "bmr": profile.bmr,
            "tdee": profile.tdee,
            "xp": profile.xp or 0,
            "level": profile.level or 1
        }
        
    return jsonify({**user_data, **profile_data}), 200

@profile_bp.route('/me', methods=['PUT'])
@jwt_required()
def update_profile():
    """Change the profile; only the fields sent are touched. A new weight also enters the weight history."""
    user = User.query.get(get_jwt_identity())
    if not user:
        return jsonify({"msg": "User not found"}), 404
    data = request.get_json(silent=True)
    try:
        changes = profile_changes(data)
        if 'name' in data:
            user.name = text(data['name'], 120, 'seu nome')
    except ValueError as error:
        db.session.rollback()
        return jsonify({"msg": str(error)}), 400

    profile = user.profile
    if not profile:
        profile = UserProfile(user_id=user.id)
        db.session.add(profile)
    weight = changes.pop('current_weight_kg', None)
    answers = dict(profile.onboarding_answers or {})
    if 'age' in changes and changes['age'] != current_age(profile, today_for(user.id)) and answers.pop('birth_date', None):
        profile.onboarding_answers = answers  # the age typed now is the one that counts
    for field, value in changes.items():
        setattr(profile, field, value)
    refresh_energy(profile)
    db.session.commit()
    if weight is not None and weight != profile.current_weight_kg:
        MetricsService.log_metric(user.id, {'weight_kg': weight})
    return jsonify({"msg": "Profile updated successfully"}), 200


@profile_bp.route('/me', methods=['DELETE'])
@jwt_required()
@limiter.limit('10 per hour')
def delete_my_account():
    """Erase the account for good. Confirm with { password }, or { confirm: "EXCLUIR" } when it has none."""
    user = User.query.get(get_jwt_identity())
    if not user:
        return jsonify({"msg": "Conta não encontrada."}), 404
    if user.role == 'admin':
        return jsonify({"msg": "Contas de administrador são excluídas pela equipe."}), 403
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}
    if user.password_hash:
        password = data.get('password')
        if not isinstance(password, str) or not check_password_hash(user.password_hash, password):
            # 403, not 401: the session is fine, and the app would sign the person out on a 401.
            return jsonify({"msg": "Senha incorreta."}), 403
    elif data.get('confirm') != 'EXCLUIR':
        return jsonify({"msg": "Escreva EXCLUIR para confirmar."}), 400
    try:
        delete_account(user)
    except DeletionBlocked as blocked:
        return jsonify({"msg": str(blocked)}), 502
    return '', 204


@profile_bp.route('/image', methods=['POST'])
@jwt_required()
def upload_profile_picture():
    """
    Upload profile picture
    ---
    tags:
      - Profile
    consumes:
      - multipart/form-data
    parameters:
      - in: formData
        name: file
        type: file
        required: true
        description: Image file (jpg, jpeg, png)
    responses:
      200:
        description: Image uploaded successfully
      400:
        description: Invalid file or format
    """
    import uuid
    from flask import url_for

    file = request.files.get('file')
    if not file:
        return jsonify({"msg": "Nenhuma imagem enviada."}), 400

    # Phones send names like "IMG_0001.HEIC" (or none) even for JPEG data,
    # so the format comes from the file's bytes, not its name.
    data = file.read(MAX_PROFILE_IMAGE_BYTES + 1)
    if not data:
        return jsonify({"msg": "Nenhuma imagem enviada."}), 400
    if len(data) > MAX_PROFILE_IMAGE_BYTES:
        return jsonify({"msg": "A imagem é muito grande. Use uma de até 10 MB."}), 400
    if not _image_extension(data):
        return jsonify({"msg": "Formato não suportado. Envie uma foto JPG, PNG, GIF ou WEBP."}), 400
    try:
        data = square_photo(data)  # also drops the GPS position phones write inside photos
    except ImageError as error:
        return jsonify({"msg": str(error)}), 400

    user = User.query.get(get_jwt_identity())
    if not user:
        return jsonify({"msg": "User not found"}), 404

    # A new name on every upload, so clients never show a cached old photo.
    try:
        stored = storage.save('avatars', f"user_{user.id}_{uuid.uuid4().hex}.jpg", data, 'jpg')
    except storage.StorageError as exc:
        return jsonify({"msg": str(exc)}), 503

    previous = user.profile_picture
    user.profile_picture = stored
    db.session.commit()

    # Remove the replaced file (never external URLs such as social login photos).
    if previous and (storage.is_r2(previous) or previous.startswith(f"{PROFILE_PICS_DIR}/user_{user.id}_")):
        storage.remove('avatars', previous)

    shown = storage.display_value(stored)
    try:
        full_url = shown if shown.startswith('http') else url_for('static', filename=shown, _external=True)
    except Exception:
        full_url = shown

    return jsonify({
        "msg": "Profile picture uploaded successfully",
        "profile_picture": shown,
        "url": full_url
    }), 200
