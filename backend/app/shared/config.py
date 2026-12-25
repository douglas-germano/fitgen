import os
from datetime import timedelta

class Config:
    # Force required environment variables
    SECRET_KEY = os.environ.get('SECRET_KEY')
    if not SECRET_KEY:
        raise ValueError("SECRET_KEY environment variable must be set")
    
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL')
    if not SQLALCHEMY_DATABASE_URI:
        raise ValueError("DATABASE_URL environment variable must be set")
    
    JWT_SECRET_KEY = os.environ.get('JWT_SECRET_KEY')
    if not JWT_SECRET_KEY:
        raise ValueError("JWT_SECRET_KEY environment variable must be set")
    
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(seconds=int(os.environ.get('JWT_ACCESS_TOKEN_EXPIRES', 7200)))  # 2 hours
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(seconds=int(os.environ.get('JWT_REFRESH_TOKEN_EXPIRES', 2592000)))  # 30 days

    # Largest request the API reads (photos go up to 10 MB each).
    MAX_CONTENT_LENGTH = 16 * 1024 * 1024

    # Cache Configuration
    CACHE_TYPE = 'RedisCache'
    if os.environ.get('REDIS_URL'):
        CACHE_REDIS_URL = os.environ.get('REDIS_URL')
    else:
        CACHE_REDIS_HOST = os.environ.get('REDIS_HOST', 'localhost')
        CACHE_REDIS_PORT = int(os.environ.get('REDIS_PORT', 6379))
        CACHE_REDIS_DB = 0
    CACHE_DEFAULT_TIMEOUT = 300
    # Fail fast if Redis is down or slow (cache_delete() in extensions ignores the error)
    CACHE_OPTIONS = {'socket_connect_timeout': 1, 'socket_timeout': 1}

class DevelopmentConfig(Config):
    DEBUG = True

class ProductionConfig(Config):
    DEBUG = False

config = {
    'development': DevelopmentConfig,
    'production': ProductionConfig,
}
