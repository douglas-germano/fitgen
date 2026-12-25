"""Logging: INFO and above to stderr, where Railway collects it."""
import logging


def setup_logger(app):
    app.logger.setLevel(logging.DEBUG if app.debug else logging.INFO)
