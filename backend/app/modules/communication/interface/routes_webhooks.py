"""Payment webhooks: RevenueCat (App Store / Google Play) and Stripe (fitgen.pro/assinar).

Both authenticate the caller before reading the payload. Any new gateway must do the same.
"""
import hmac
import os

from flask import Blueprint, current_app, jsonify, request

from app.modules.identity.application.revenuecat import apply_revenuecat_event
from app.shared.extensions import db

webhooks_bp = Blueprint('webhooks', __name__)


@webhooks_bp.route('/revenuecat', methods=['POST'])
def revenuecat_webhook():
    """
    RevenueCat webhook (App Store / Google Play subscriptions).

    Configure in RevenueCat -> Integrations -> Webhooks:
      URL: https://<api>/api/webhooks/revenuecat
      Authorization header: the exact value of REVENUECAT_WEBHOOK_AUTH
    """
    expected = os.getenv('REVENUECAT_WEBHOOK_AUTH')
    if not expected:
        current_app.logger.error("REVENUECAT_WEBHOOK_AUTH is not set; refusing RevenueCat webhook")
        return jsonify({"msg": "Webhook not configured"}), 503
    if not hmac.compare_digest(request.headers.get('Authorization', ''), expected):
        return jsonify({"msg": "Unauthorized"}), 401

    event = (request.get_json(silent=True) or {}).get('event')
    if not isinstance(event, dict):
        return jsonify({"msg": "Invalid payload"}), 400

    try:
        outcome = apply_revenuecat_event(event)
        db.session.commit()
        current_app.logger.info("RevenueCat %s -> %s", event.get('type'), outcome)
        return jsonify({"msg": outcome}), 200
    except Exception:
        current_app.logger.exception("Error processing RevenueCat webhook")
        db.session.rollback()
        return jsonify({"msg": "Error processing webhook"}), 500


@webhooks_bp.route('/stripe', methods=['POST'])
def stripe_webhook():
    """
    Stripe webhook (web checkout at fitgen.pro/assinar).

    Stripe Dashboard -> Developers -> Webhooks -> endpoint https://<api>/api/webhooks/stripe
    Events: checkout.session.completed, customer.subscription.created/updated/deleted,
    invoice.paid, invoice.payment_failed. Signing secret -> STRIPE_WEBHOOK_SECRET.
    """
    import stripe
    from app.modules.identity.application import stripe_billing

    try:
        event = stripe_billing.construct_event(request.get_data(), request.headers.get('Stripe-Signature', ''))
    except stripe_billing.StripeNotConfigured:
        current_app.logger.error("STRIPE_WEBHOOK_SECRET is not set; refusing Stripe webhook")
        return jsonify({"msg": "Webhook not configured"}), 503
    except (ValueError, stripe.SignatureVerificationError):
        return jsonify({"msg": "Invalid signature"}), 400

    try:
        outcome = stripe_billing.apply_stripe_event(event)
        db.session.commit()
        current_app.logger.info("Stripe %s -> %s", event["type"], outcome)
        return jsonify({"msg": outcome}), 200
    except Exception:
        current_app.logger.exception("Error processing Stripe webhook")
        db.session.rollback()
        return jsonify({"msg": "Error processing webhook"}), 500
