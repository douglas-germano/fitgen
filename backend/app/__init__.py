from flask import Flask, jsonify
import os
from flask_cors import CORS
from app.shared.config import config
from app.shared.extensions import db, migrate, jwt, swagger, cache, limiter
from app.shared.utils.logger import setup_logger

def create_app(config_name=None):
    """`APP_ENV` picks the config (production unless it says development)."""
    app = Flask(__name__)
    app.config.from_object(config[config_name or os.environ.get('APP_ENV', 'production')])

    from app.shared.monitoring import init_monitoring
    init_monitoring(app)
    
    # Configure ProxyFix for Nginx
    from werkzeug.middleware.proxy_fix import ProxyFix
    app.wsgi_app = ProxyFix(
        app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_prefix=1
    )
    
    # Swagger Configuration
    app.config['SWAGGER'] = {
        'title': 'FitGen API',
        'uiversion': 3,
        'version': '1.0.0',
        'description': 'API documentation for FitGen backend'
    }

    # Initialize CORS
    CORS(app, resources={r"/*": {
        "origins": ["http://localhost:3000", "http://localhost:3001", 
        "http://127.0.0.1:3000", "http://127.0.0.1:3001",
        "https://fitgen.pages.dev",
        # Painel admin (Cloudflare Pages) e domínio oficial
        "https://fitgen-admin.pages.dev", "https://admin.fitgen.pro",
        "https://fitgen.pro", "https://www.fitgen.pro"],
        "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
        "allow_headers": ["Content-Type", "Authorization", "X-Requested-With", "Accept", "X-Timezone"],
        "expose_headers": ["Content-Type", "Authorization"],
        "supports_credentials": True,
        "max_age": 600
    }})
    
    
    # Initialize Rate Limiter with fallback to in-memory storage
    redis_url = os.environ.get('REDIS_URL')
    redis_host = os.environ.get('REDIS_HOST')
    
    if redis_url:
        # Use REDIS_URL if provided (Railway format)
        app.config['RATELIMIT_STORAGE_URI'] = redis_url
        app.config['RATELIMIT_STRATEGY'] = "fixed-window"
        app.logger.info(f"Using Redis from REDIS_URL")
    elif redis_host:
        # Fallback to building URL from REDIS_HOST, REDIS_PORT, REDIS_PASSWORD
        redis_port = os.environ.get('REDIS_PORT', 6379)
        redis_password = os.environ.get('REDIS_PASSWORD')
        
        if redis_password:
            redis_uri = f"redis://:{redis_password}@{redis_host}:{redis_port}"
        else:
            redis_uri = f"redis://{redis_host}:{redis_port}"
            
        app.config['RATELIMIT_STORAGE_URI'] = redis_uri
        app.config['RATELIMIT_STRATEGY'] = "fixed-window"
        app.logger.info(f"Using Redis from REDIS_HOST: {redis_host}")
    else:
        # Fallback to in-memory storage (for deployments without Redis)
        app.config['RATELIMIT_STORAGE_URI'] = "memory://"
        app.config['RATELIMIT_STRATEGY'] = "fixed-window"
        app.logger.info("Using in-memory storage for rate limiting")
    
    # Redis down or slow must not take the API with it: answer within 1 s, then count
    # in this process's memory until Redis is back (flask-limiter checks it periodically).
    # Without this every request failed with 500 while Redis was unreachable.
    app.config['RATELIMIT_SWALLOW_ERRORS'] = True
    app.config['RATELIMIT_IN_MEMORY_FALLBACK_ENABLED'] = True
    if app.config['RATELIMIT_STORAGE_URI'].startswith('redis'):
        app.config['RATELIMIT_STORAGE_OPTIONS'] = {'socket_connect_timeout': 1, 'socket_timeout': 1}

    # RATELIMIT_ENABLED=false switches every limit off (e.g. during a load test)
    app.config.setdefault('RATELIMIT_ENABLED', os.environ.get('RATELIMIT_ENABLED', 'true').lower() not in ('false', '0', 'no', 'off'))
    limiter.init_app(app)
    # Store limiter in app for access in routes
    app.limiter = limiter
    
    
    # PostgreSQL pool, per gunicorn worker. Must be set BEFORE db.init_app (the engine
    # is built there; set afterwards it was silently ignored and the pool stayed 5+10).
    # Budget: replicas x workers x (size + overflow) must stay under Postgres
    # max_connections (100 on Railway, 3 reserved). Default 5+8 = 13 per worker:
    # 3 replicas x 2 workers = 78, leaving room for migrations and admin sessions.
    # AI routes release their connection before calling the AI, so 13 goes a long way.
    if (app.config.get('SQLALCHEMY_DATABASE_URI') or '').startswith('postgresql'):
        app.config['SQLALCHEMY_ENGINE_OPTIONS'] = {
            'pool_pre_ping': True,
            'pool_recycle': 300,
            'pool_size': int(os.environ.get('DB_POOL_SIZE', '5')),
            'max_overflow': int(os.environ.get('DB_MAX_OVERFLOW', '8')),
            'pool_timeout': int(os.environ.get('DB_POOL_TIMEOUT', '10')),
        }
    db.init_app(app)
    
    migrate.init_app(app, db)
    jwt.init_app(app)

    # Flask-JWT-Extended answers 422 for bad/foreign tokens (e.g. signed with an
    # old SECRET). Clients only recover the session on 401, so normalize it.
    @jwt.invalid_token_loader
    def _invalid_token(reason):
        return jsonify({'msg': reason, 'error': 'invalid_token'}), 401

    @jwt.token_in_blocklist_loader
    def _session_revoked(_header, payload):
        from app.shared.sessions import is_revoked
        return is_revoked(payload)

    @jwt.unauthorized_loader
    def _missing_token(reason):
        return jsonify({'msg': reason, 'error': 'authorization_required'}), 401

    if app.debug:  # the API map is for development only
        swagger.init_app(app)
    cache.init_app(app)
    
    # Setup logging
    setup_logger(app)

    from app.modules.communication.application.email_service import missing_config as email_missing_config
    if not app.testing and email_missing_config():
        app.logger.warning('Brevo email disabled, missing env: %s', ', '.join(email_missing_config()))

    # Import models to ensure they are registered with SQLAlchemy
    # Import model registry to ensure all models are known to SQLAlchemy
    from app.shared import model_registry
    
    # Register commands
    from app.commands import (
        apply_community_sharing_defaults_command, community_nudge_command, community_seed_challenges_command, community_seed_defaults_command,
        migrate_db_command, promote_user_command, seed_command, seed_exercises_command, agent_tick_command,
    )
    app.cli.add_command(agent_tick_command)
    app.cli.add_command(seed_command)
    app.cli.add_command(promote_user_command)
    app.cli.add_command(community_nudge_command)
    app.cli.add_command(community_seed_challenges_command)
    app.cli.add_command(community_seed_defaults_command)
    app.cli.add_command(seed_exercises_command)
    app.cli.add_command(migrate_db_command)
    app.cli.add_command(apply_community_sharing_defaults_command)

    from app.modules.identity.interface.routes.auth import auth_bp
    from app.modules.identity.interface.routes.referrals import referrals_bp
    from app.modules.identity.interface.routes.onboarding import onboarding_bp
    from app.modules.training.interface.routes_workouts import workouts_bp
    from app.modules.training.interface.routes_exercises import exercises_bp
    from app.modules.training.interface.routes_outdoor import outdoor_bp
    from app.modules.training.interface.routes_practices import practices_bp
    from app.modules.nutrition.interface.routes_nutrition import nutrition_bp
    from app.modules.nutrition.interface.routes_history import nutrition_history_bp
    from app.modules.nutrition.interface.routes_diet import diet_bp
    from app.modules.nutrition.interface.routes_hydration import hydration_bp
    from app.modules.gamification.interface.routes import gamification_bp
    from app.modules.analytics.interface.routes_metrics import metrics_bp
    from app.modules.identity.interface.routes.profile import profile_bp
    from app.modules.identity.interface.routes.subscriptions import subscriptions_bp
    from app.modules.identity.interface.routes.admin import admin_bp
    from app.modules.identity.interface.routes import admin_finance  # noqa: F401  (adds /admin/finance/* routes)
    from app.modules.communication.interface.routes_feedback import feedback_bp
    from app.modules.communication.interface.routes_notifications import notifications_bp
    from app.modules.analytics.interface.routes_progress import progress_bp
    from app.modules.communication.interface.routes_webhooks import webhooks_bp
    from app.modules.coach.interface.routes import chat_bp
    from app.modules.community.interface.routes_feed import feed_bp as community_feed_bp
    from app.modules.community.interface.routes_groups import groups_bp as community_groups_bp
    from app.modules.community.interface.routes_challenges import challenges_bp as community_challenges_bp
    from app.modules.community.interface.routes_people import people_bp as community_people_bp
    from app.modules.community.interface.routes_messages import messages_bp as community_messages_bp
    
    app.register_blueprint(auth_bp, url_prefix='/api/auth')
    app.register_blueprint(referrals_bp, url_prefix='/api/referrals')
    app.register_blueprint(onboarding_bp, url_prefix='/api/onboarding')
    app.register_blueprint(workouts_bp, url_prefix='/api/workouts')
    app.register_blueprint(exercises_bp, url_prefix='/api/exercises')
    app.register_blueprint(outdoor_bp, url_prefix='/api/exercises/outdoor')
    app.register_blueprint(practices_bp, url_prefix='/api/exercises/practices')
    app.register_blueprint(nutrition_bp, url_prefix='/api/nutrition')
    app.register_blueprint(nutrition_history_bp, url_prefix='/api/nutrition')
    app.register_blueprint(diet_bp, url_prefix='/api/diet')
    app.register_blueprint(hydration_bp, url_prefix='/api/hydration')
    app.register_blueprint(gamification_bp, url_prefix='/api/gamification')
    app.register_blueprint(metrics_bp, url_prefix='/api/metrics')
    from app.modules.analytics.interface.routes_health import health_bp
    app.register_blueprint(health_bp, url_prefix='/api/health')
    app.register_blueprint(profile_bp, url_prefix='/api/profile')
    app.register_blueprint(subscriptions_bp, url_prefix='/api/subscriptions')
    app.register_blueprint(admin_bp, url_prefix='/api/admin')
    app.register_blueprint(feedback_bp, url_prefix='/api/feedback')
    app.register_blueprint(notifications_bp, url_prefix='/api/notifications')
    app.register_blueprint(progress_bp, url_prefix='/api/progress')
    app.register_blueprint(webhooks_bp, url_prefix='/api/webhooks')
    app.register_blueprint(chat_bp, url_prefix='/api/chat')
    for community_bp in (community_feed_bp, community_groups_bp, community_challenges_bp, community_people_bp, community_messages_bp):
        app.register_blueprint(community_bp, url_prefix='/api/community')
    from app.modules.community.interface.routes_admin import clubs_admin_bp
    app.register_blueprint(clubs_admin_bp, url_prefix='/api/admin/clubs')
    from app.modules.community.interface.routes_admin_reports import reports_admin_bp
    app.register_blueprint(reports_admin_bp, url_prefix='/api/admin/reports')
    
    
    from app.shared.subscription_access import init_subscription_gate
    init_subscription_gate(app)
    from app.shared.user_timezone import init_user_timezone
    init_user_timezone(app)

    @app.route('/health')
    def health_check():
        """Enhanced health check with database status"""
        try:
            # Test database connection
            db.session.execute(db.text('SELECT 1'))
            db_status = 'healthy'
        except Exception as e:
            app.logger.error(f'Health check DB error: {str(e)}')
            db_status = 'unhealthy'
        
        from datetime import datetime
        status_code = 200 if db_status == 'healthy' else 503
        
        return {
            'status': 'healthy' if db_status == 'healthy' else 'unhealthy',
            'service': 'fitgen-backend',
            'database': db_status,
            'timestamp': datetime.utcnow().isoformat()
        }, status_code

    @app.route('/static/<path:filename>')
    @app.route('/api/static/<path:filename>')
    def serve_static(filename):
        from flask import send_from_directory
        import os
        return send_from_directory(os.path.join(app.root_path, 'static'), filename)

    return app
