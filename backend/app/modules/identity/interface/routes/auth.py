from flask import Blueprint, request, jsonify, current_app
from werkzeug.security import generate_password_hash, check_password_hash
from flask_jwt_extended import (
    create_access_token, create_refresh_token, jwt_required, 
    get_jwt_identity, get_jwt
)
from marshmallow import ValidationError
from app.shared.extensions import client_ip, db, limiter
from app.shared.sessions import end_sessions
from app.modules.identity.domain.models import User
from app.modules.identity.interface.schemas import RegisterSchema, LoginSchema
from app.modules.identity.application.referrals import attribute_signup, lookup_code
from app.shared.utils.password import validate_password_strength
from app.modules.identity.application.social_auth import SocialAuthError, verify_id_token
from datetime import datetime, timedelta
import secrets

auth_bp = Blueprint('auth', __name__)


def _find_by_email(email):
    """Emails are the same whatever the capitals. Two old accounts may differ only by them: exact match wins."""
    email = str(email).strip().lower()
    matches = User.query.filter(db.func.lower(User.email) == email).all()
    return next((user for user in matches if user.email == email), matches[0] if matches else None)


def _email_and_ip_key():
    data = request.get_json(silent=True)
    email = data.get('email') if isinstance(data, dict) else None
    return f"{str(email or '').strip().lower()[:255]}|{client_ip()}"


@auth_bp.route('/register', methods=['POST'])
@limiter.limit("10 per minute")
def register():
    """
    Register new user with validation
    ---
    tags:
      - Auth
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - email
            - password
            - name
          properties:
            email:
              type: string
            password:
              type: string
            name:
              type: string
    responses:
      201:
        description: User registered successfully
      400:
        description: Validation error
      409:
        description: Email already exists
    """
    
    data = request.get_json()
    
    # Validate request data
    code = None
    if isinstance(data, dict) and (raw_code := data.pop("referral_code", None)):
        code = lookup_code(raw_code)
        if code is None:
            return jsonify({"msg": "Código de indicação inválido."}), 400
    schema = RegisterSchema()
    try:
        validated_data = schema.load(data)
    except ValidationError as err:
        current_app.logger.warning(f'Registration validation failed: {err.messages}')
        return jsonify({"msg": "Validation error", "errors": err.messages}), 400
    
    # Check password strength
    valid, msg = validate_password_strength(validated_data['password'])
    if not valid:
        return jsonify({"msg": msg}), 400
    
    # Check if email already exists
    if _find_by_email(validated_data['email']):
        return jsonify({"msg": "Email já cadastrado"}), 409
    
    # Sanitize and validate phone
    phone = validated_data.get('phone')
    if phone:
        # Remove non-digits
        import re
        phone = re.sub(r'\D', '', phone)
        # Check if phone already exists
        if User.query.filter_by(phone=phone).first():
            return jsonify({"msg": "Telefone já cadastrado"}), 409

    # Hash password
    hashed_password = generate_password_hash(validated_data['password'])
    
    # Create new user
    new_user = User(
        email=validated_data['email'],
        password_hash=hashed_password,
        name=validated_data['name'],
        phone=phone,
        subscription_status='free'  # no access until a subscription / trial starts
    )
    
    db.session.add(new_user)
    attribute_signup(new_user, code)
    db.session.commit()
    
    current_app.logger.info(f'New user registered: {new_user.id}')
    
    return jsonify({
        "msg": "Usuário registrado com sucesso",
        "user_id": str(new_user.id)
    }), 201

@auth_bp.route('/login', methods=['POST'])
@limiter.limit("30 per minute", key_func=client_ip)
@limiter.limit("5 per minute", key_func=_email_and_ip_key)
def login():
    """
    Login with rate limiting
    ---
    tags:
      - Auth
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - email
            - password
          properties:
            email:
              type: string
            password:
              type: string
    responses:
      200:
        description: Login successful
      401:
        description: Invalid credentials
      403:
        description: Account suspended or inactive
    """
    data = request.get_json()
    
    # Validate request data
    schema = LoginSchema()
    try:
        validated_data = schema.load(data)
    except ValidationError as err:
        current_app.logger.warning(f'Login validation failed: {err.messages}')
        return jsonify({"msg": "Validation error", "errors": err.messages}), 400
    
    user = _find_by_email(validated_data['email'])
    
    if not user or not user.password_hash or not check_password_hash(user.password_hash, validated_data['password']):
        return jsonify({"msg": "Credenciais inválidas"}), 401

    blocked = _blocked_response(user)
    if blocked:
        current_app.logger.warning(f'Blocked login attempt for: {user.id}')
        return blocked

    current_app.logger.info(f'User logged in: {user.id}')
    return jsonify(_session_payload(user)), 200


def _blocked_response(user):
    """403 response when the account can't sign in, else None."""
    if not user.is_active:
        return jsonify({"msg": "Conta desativada"}), 403
    if user.subscription_status == 'suspended':
        return jsonify({
            "msg": "Conta suspensa. Fale com suporte@fitgen.pro.",
            "status": "suspended"
        }), 403
    return None


def _session_payload(user, **extra):
    """Issue tokens and build the login response (also stamps last_login)."""
    user.last_login = datetime.utcnow()
    db.session.commit()

    onboarding_done = user.onboarding_completed
    if user.profile and hasattr(user.profile, 'onboarding_completed'):
        onboarding_done = onboarding_done or user.profile.onboarding_completed

    return {
        "access_token": create_access_token(identity=str(user.id)),
        "refresh_token": create_refresh_token(identity=str(user.id)),
        "onboarding_completed": onboarding_done,
        "user": {
            "id": str(user.id),
            "email": user.email,
            "name": user.name,
            "role": user.role
        },
        **extra,
    }


@auth_bp.route('/social', methods=['POST'])
@limiter.limit("10 per minute")
def social_login():
    """
    Sign in (or sign up) with a Google or Apple id_token
    ---
    tags:
      - Auth
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - provider
            - id_token
          properties:
            provider:
              type: string
              enum: [google, apple]
            id_token:
              type: string
            name:
              type: string
              description: Apple only sends the name on the first sign-in; the app forwards it
    responses:
      200:
        description: Login successful (created=true when the account is new)
      401:
        description: Invalid token
      403:
        description: Account suspended or inactive
    """
    data = request.get_json(silent=True) or {}
    provider = data.get('provider')
    token = data.get('id_token')
    if provider not in ('google', 'apple') or not token:
        return jsonify({"msg": "provider e id_token são obrigatórios"}), 400

    try:
        identity = verify_id_token(provider, token)
    except SocialAuthError as err:
        current_app.logger.warning(f'Social login rejected ({provider}): {err}')
        return jsonify({"msg": str(err)}), 401

    sub_column = User.google_sub if provider == 'google' else User.apple_sub
    sub_attr = 'google_sub' if provider == 'google' else 'apple_sub'
    user = User.query.filter(sub_column == identity['sub']).first()
    created = False

    if not user:
        email = identity['email']
        if not email:
            return jsonify({"msg": "Não recebemos seu email. Tente outro método de login."}), 400
        user = _find_by_email(email)
        if user:
            # Only link to an existing account when the provider vouches for the email.
            if not identity['email_verified']:
                return jsonify({"msg": "Email não verificado pelo provedor"}), 409
            if user.password_hash and not user.email_verified_at:
                # Nobody ever proved to own this inbox, so whoever chose the password may be someone else
                # who signed up with this address first. The provider vouches for this person: the old
                # password and sessions stop working ("esqueci a senha" creates a new one).
                user.password_hash = None
                end_sessions(user)
            user.email_verified_at = user.email_verified_at or datetime.utcnow()
            setattr(user, sub_attr, identity['sub'])
        else:
            name = (data.get('name') or identity['name'] or '').strip() or email.split('@')[0]
            user = User(
                email=email,
                password_hash=None,
                name=name[:100],
                subscription_status='free',
                email_verified_at=datetime.utcnow() if identity['email_verified'] else None,
            )
            setattr(user, sub_attr, identity['sub'])
            db.session.add(user)
            raw_code = data.get("referral_code")
            code = lookup_code(raw_code) if raw_code else None
            if raw_code and code is None:
                return jsonify({"msg": "Código de indicação inválido."}), 400
            attribute_signup(user, code)
            created = True
        db.session.commit()

    blocked = _blocked_response(user)
    if blocked:
        return blocked

    current_app.logger.info(f'User logged in via {provider}: {user.id} (created={created})')
    return jsonify(_session_payload(user, created=created)), 200

@auth_bp.route('/refresh', methods=['POST'])
@jwt_required(refresh=True)
def refresh():
    """
    Refresh access token
    ---
    tags:
      - Auth
    security:
      - Bearer: []
    responses:
      200:
        description: Token refreshed
        schema:
          type: object
          properties:
            access_token:
              type: string
            refresh_token:
              type: string
    """
    current_user_id = get_jwt_identity()
    # A new refresh token each time: whoever keeps using the app never has to sign in again.
    return jsonify({
        "access_token": create_access_token(identity=current_user_id),
        "refresh_token": create_refresh_token(identity=current_user_id),
    }), 200

@auth_bp.route('/me', methods=['GET'])
@jwt_required()
def me():
    """
    Get current user info
    ---
    tags:
      - Auth
    responses:
      200:
        description: User info
      404:
        description: User not found
    """
    current_user_id = get_jwt_identity()
    user = User.query.get(current_user_id)
    
    if not user:
        current_app.logger.error(f'User not found: {current_user_id}')
        return jsonify({"msg": "User not found"}), 404
    
    return jsonify({
        "id": str(user.id),
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "subscription_status": user.subscription_status,
        "onboarding_completed": user.onboarding_completed,
        "has_password": bool(user.password_hash)
    }), 200

@auth_bp.route('/forgot-password', methods=['POST'])
@limiter.limit("20 per hour", key_func=client_ip)
@limiter.limit("5 per hour", key_func=_email_and_ip_key)
def forgot_password():
    """
    Request password reset
    ---
    tags:
      - Auth
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - email
          properties:
            email:
              type: string
    responses:
      200:
        description: Password reset email sent
      400:
        description: Validation error
    """
    data = request.get_json(silent=True) or {}
    email = data.get('email')
    
    if not email:
        return jsonify({"msg": "Email é obrigatório"}), 400
        
    user = _find_by_email(email)
    
    # Even if user not found, return 200 to prevent email enumeration
    if not user:
        # Simulate processing time
        return jsonify({"msg": "Se o email existir, as instruções foram enviadas."}), 200
        
    # Generate reset token
    token = secrets.token_urlsafe(32)
    user.reset_token = token
    user.reset_token_expires = datetime.utcnow() + timedelta(hours=1)
    
    db.session.commit()
    
    # Send email via Brevo
    from app.modules.communication.application.email_service import EmailService
    import os
    email_service = EmailService()
    
    # The web reset page lives on the admin site (frontend `reset-password`, admin.fitgen.pro).
    frontend_url = os.getenv('FRONTEND_URL', 'https://admin.fitgen.pro').rstrip('/')
    reset_link = f"{frontend_url}/reset-password?token={token}"
    
    # The link only ever travels by email: it must never be in this answer nor in the logs.
    if not email_service.send_password_reset_email(user.email, reset_link):
        current_app.logger.error(f"Failed to send password reset email to user {user.id}")

    return jsonify({"msg": "Se o email existir, as instruções foram enviadas."}), 200

@auth_bp.route('/reset-password', methods=['POST'])
@limiter.limit("10 per minute", key_func=client_ip)
def reset_password():
    """
    Reset password with token
    ---
    tags:
      - Auth
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - token
            - new_password
          properties:
            token:
              type: string
            new_password:
              type: string
    responses:
      200:
        description: Password reset successfully
      400:
        description: Invalid or expired token
    """
    data = request.get_json(silent=True) or {}
    token = data.get('token')
    new_password = data.get('new_password')
    
    if not token or not new_password:
        return jsonify({"msg": "Token e nova senha são obrigatórios"}), 400
        
    user = User.query.filter_by(reset_token=token).first()
    
    if not user or not user.reset_token_expires or user.reset_token_expires < datetime.utcnow():
        return jsonify({"msg": "Token inválido ou expirado"}), 400
        
    # Validate new password
    valid, msg = validate_password_strength(new_password)
    if not valid:
        return jsonify({"msg": msg}), 400
        
    # Update password
    user.password_hash = generate_password_hash(new_password)
    user.reset_token = None
    user.reset_token_expires = None
    user.email_verified_at = datetime.utcnow()  # the link arrived in their inbox
    end_sessions(user)
    
    db.session.commit()
    
    return jsonify({"msg": "Senha redefinida com sucesso"}), 200

@auth_bp.route('/change-password', methods=['POST'])
@jwt_required()
def change_password():
    """
    Change password for logged-in user
    ---
    tags:
      - Auth
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - old_password
            - new_password
          properties:
            old_password:
              type: string
            new_password:
              type: string
    responses:
      200:
        description: Password changed successfully
      400:
        description: Validation error
      401:
        description: Incorrect old password
    """
    current_user_id = get_jwt_identity()
    data = request.get_json()
    
    old_password = data.get('old_password')
    new_password = data.get('new_password')
    
    user = User.query.get(current_user_id)

    # Google/Apple-only accounts have no password yet: let them set one.
    if not new_password or (user.password_hash and not old_password):
        return jsonify({"msg": "Senha atual e nova senha são obrigatórias"}), 400

    if user.password_hash and not check_password_hash(user.password_hash, old_password):
        return jsonify({"msg": "Senha atual incorreta"}), 401
    
    # Validate new password
    valid, msg = validate_password_strength(new_password)
    if not valid:
        return jsonify({"msg": msg}), 400
        
    user.password_hash = generate_password_hash(new_password)
    end_sessions(user)
    db.session.commit()
    
    # Every other device is signed out; this one goes on with the new tokens.
    return jsonify({
        "msg": "Senha alterada com sucesso",
        "access_token": create_access_token(identity=current_user_id),
        "refresh_token": create_refresh_token(identity=current_user_id),
    }), 200


