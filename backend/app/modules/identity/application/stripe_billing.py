"""Stripe web checkout (fitgen.pro/assinar): card + Pix (Pix Automático) subscriptions.

Flow:
  1. `create_checkout_session(user)` → Stripe Checkout in subscription mode (R$ 29,90/mês,
     7-day trial for first-time subscribers). `client_reference_id` and subscription metadata
     carry the FitGen user id.
  2. Stripe calls `/api/webhooks/stripe` (signature-verified); `apply_stripe_event` moves the
     user's access window (`subscription_status` / `subscription_expires_at`) and feeds the
     finance ledger through `billing_recorder`.
  3. `create_portal_session(user)` lets the customer cancel or change the payment method.

The iPhone app keeps using RevenueCat (App Store); both paths converge on the same access fields.

Env:
  STRIPE_SECRET_KEY          sk_test_… / sk_live_…
  STRIPE_WEBHOOK_SECRET      whsec_… of the /api/webhooks/stripe endpoint
  STRIPE_PRICE_LOOKUP_KEY    lookup key of the monthly BRL price (default fitgen_monthly_brl)
  STRIPE_YEARLY_PRICE_LOOKUP_KEY  yearly card price, 2 months off (default fitgen_yearly_brl)
  STRIPE_TRIAL_DAYS          default 7 (0 disables the trial)
  STRIPE_PIX_MANDATE_MAX     max BRL cents the Pix Automático mandate allows (default 2× price)
  STRIPE_PAYMENT_METHOD_CONFIGURATION      pmc_… for the card subscription (else the account default)
  STRIPE_PIX_PRICE_LOOKUP_KEY              one-time price of the Pix prepaid period (default fitgen_pix_30d_brl)
  STRIPE_PIX_PAYMENT_METHOD_CONFIGURATION  pmc_… with only Pix enabled, for the prepaid checkout
  STRIPE_PIX_YEARLY_PRICE_LOOKUP_KEY       one-time price of the Pix prepaid year (default fitgen_pix_365d_brl)
  PIX_PREPAID_DAYS                         access granted per monthly Pix payment (default 30; yearly = 365)
  SITE_URL                   default https://fitgen.pro
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

import stripe
from flask import current_app

from app.modules.identity.application.access_window import end_period, extend_to
from app.modules.identity.application.referrals import preserve_bonus, record_referral_payment
from app.modules.identity.application.billing_recorder import safe_record
from app.modules.identity.domain.models import User
from app.modules.identity.domain.subscription import Subscription
from app.shared.extensions import db

GATEWAY = "stripe"
ACTIVE = {"trialing", "active"}
ENDED = {"canceled", "unpaid", "incomplete_expired"}


class StripeNotConfigured(RuntimeError):
    pass


def _client() -> stripe.StripeClient:
    key = os.getenv("STRIPE_SECRET_KEY")
    if not key:
        raise StripeNotConfigured("STRIPE_SECRET_KEY is not set")
    return stripe.StripeClient(key)


def _site() -> str:
    return os.getenv("SITE_URL", "https://fitgen.pro").rstrip("/")


def _branding() -> dict:
    """Per-session Checkout branding (black and white). Kept per session on purpose: the Stripe
    account is shared with other businesses, so the account-wide branding stays untouched."""
    site = _site() if _site().startswith("https://") else "https://fitgen.pro"
    return {
        "display_name": "FitGen",
        "logo": {"type": "url", "url": f"{site}/brand/fitgen-logo.png"},
        "icon": {"type": "url", "url": f"{site}/brand/fitgen-icon-square.png"},
        "button_color": "#111111",
        "background_color": "#ffffff",
        "border_style": "pill",
        "font_family": "be_vietnam_pro",
    }


def _dt(ts) -> datetime | None:
    return datetime.fromtimestamp(int(ts), tz=timezone.utc).replace(tzinfo=None) if ts else None


def _get(obj, key, default=None):
    """Works for StripeObject and plain dicts (tests / raw webhook payloads)."""
    try:
        value = obj[key]
    except (KeyError, TypeError, AttributeError):
        return default
    return default if value is None else value


PLANS = ("monthly", "yearly")


def _price(client: stripe.StripeClient, plan: str = "monthly"):
    lookup = (os.getenv("STRIPE_YEARLY_PRICE_LOOKUP_KEY", "fitgen_yearly_brl") if plan == "yearly"
              else os.getenv("STRIPE_PRICE_LOOKUP_KEY", "fitgen_monthly_brl"))
    prices = client.v1.prices.list(params={"lookup_keys": [lookup], "active": True, "limit": 1})
    if not prices.data:
        raise StripeNotConfigured(f"No active Stripe price with lookup_key={lookup}")
    return prices.data[0]


def _subscription_row(user) -> Subscription | None:
    return Subscription.query.filter_by(user_id=user.id).first()


def _ensure_customer(client: stripe.StripeClient, user) -> str:
    sub = _subscription_row(user)
    if sub and sub.stripe_customer_id:
        return sub.stripe_customer_id
    customer = client.v1.customers.create(params={
        "email": user.email,
        "name": user.name,
        "metadata": {"user_id": str(user.id)},
    })
    if not sub:
        sub = Subscription(user_id=user.id, plan_type="free", status="incomplete", currency="BRL")
        db.session.add(sub)
    sub.stripe_customer_id = customer.id
    db.session.commit()
    return customer.id


def _trial_days(user) -> int:
    days = int(os.getenv("STRIPE_TRIAL_DAYS", "7"))
    sub = _subscription_row(user)
    had_subscription = bool(sub and (sub.stripe_subscription_id or sub.external_subscription_id)) or bool(user.subscription_expires_at)
    return 0 if had_subscription else days


def create_checkout_session(user, plan: str = "monthly") -> str:
    """Returns the hosted Checkout URL."""
    client = _client()
    price = _price(client, plan)
    trial = _trial_days(user)
    subscription_data = {"metadata": {"user_id": str(user.id)}}
    if trial:
        subscription_data["trial_period_days"] = trial
    mandate_max = int(os.getenv("STRIPE_PIX_MANDATE_MAX", "0")) or (price.unit_amount or 2990) * 2

    base = {
        "mode": "subscription",
        "customer": _ensure_customer(client, user),
        "client_reference_id": str(user.id),
        "line_items": [{"price": price.id, "quantity": 1}],
        "subscription_data": subscription_data,
        "locale": "pt-BR",
        "branding_settings": _branding(),
        "allow_promotion_codes": True,
        "success_url": f"{_site()}/assinatura-confirmada",
        "cancel_url": f"{_site()}/assinar?checkout=cancelado",
    }
    # Payment methods come from a Dashboard "payment method configuration" (card + Pix);
    # `payment_method_types` is no longer accepted by Checkout in current API versions.
    pmc = os.getenv("STRIPE_PAYMENT_METHOD_CONFIGURATION")
    if pmc:
        base["payment_method_configuration"] = pmc
    with_pix = {
        **base,
        "payment_method_options": {"pix": {"mandate_options": {
            "amount": mandate_max, "payment_schedule": "monthly",
        }}},
    }
    try:
        session = client.v1.checkout.sessions.create(params=with_pix)
    except stripe.InvalidRequestError as exc:
        # Pix Automático mandate rejected (not enabled yet): don't block card sales.
        current_app.logger.warning("Stripe Checkout with Pix mandate rejected, retrying without it: %s", exc.user_message or exc)
        session = client.v1.checkout.sessions.create(params=base)
    return session.url


def has_card_subscription(user) -> bool:
    """A card subscription that still renews by itself (so a second purchase would charge twice)."""
    sub = _subscription_row(user)
    if not sub or not sub.stripe_subscription_id or sub.payment_method == "pix":
        return False
    if user.subscription_status == "past_due":
        return True
    return user.subscription_status == "active" and (user.subscription_expires_at or datetime.min) > datetime.utcnow()


def create_pix_checkout_session(user, plan: str = "monthly") -> str:
    """One-time Pix payment that grants PIX_PREPAID_DAYS of access (no auto-renewal).

    Pix Automático (recurring Pix) is not enabled on the account yet; until it is, Pix buyers
    prepay each period. Paying while access is still valid extends it from the current expiry.
    """
    client = _client()
    yearly = plan == "yearly"
    lookup = (os.getenv("STRIPE_PIX_YEARLY_PRICE_LOOKUP_KEY", "fitgen_pix_365d_brl") if yearly
              else os.getenv("STRIPE_PIX_PRICE_LOOKUP_KEY", "fitgen_pix_30d_brl"))
    prices = client.v1.prices.list(params={"lookup_keys": [lookup], "active": True, "limit": 1})
    if not prices.data:
        raise StripeNotConfigured(f"No active Stripe price with lookup_key={lookup}")
    days = "365" if yearly else str(int(os.getenv("PIX_PREPAID_DAYS", "30")))
    metadata = {"user_id": str(user.id), "kind": "pix_prepaid", "days": days}
    params = {
        "mode": "payment",
        "customer": _ensure_customer(client, user),
        "client_reference_id": str(user.id),
        "line_items": [{"price": prices.data[0].id, "quantity": 1}],
        "metadata": metadata,
        "payment_intent_data": {"metadata": metadata, "description": "FitGen Premium · " + ("1 ano" if yearly else f"{days} dias") + " (Pix)"},
        "payment_method_options": {"pix": {"expires_after_seconds": 3600}},
        "locale": "pt-BR",
        "branding_settings": _branding(),
        "success_url": f"{_site()}/assinatura-confirmada",
        "cancel_url": f"{_site()}/assinar?checkout=cancelado",
    }
    pmc = os.getenv("STRIPE_PIX_PAYMENT_METHOD_CONFIGURATION")
    if pmc:
        params["payment_method_configuration"] = pmc
    return client.v1.checkout.sessions.create(params=params).url


def _grant_pix_prepaid(session, *, live=True) -> str:
    """Extends access for a paid Pix prepaid Checkout session (idempotent per session)."""
    from app.modules.identity.domain.subscription import PaymentHistory

    user = _user_for(session)
    if not user:
        return "ignored:unknown-user"
    if _get(session, "payment_status") != "paid":
        return "pix:awaiting-payment"  # QR code issued; async_payment_succeeded follows
    session_id = _get(session, "id")
    if session_id and PaymentHistory.query.filter_by(external_payment_id=session_id, status="completed").first():
        return "pix:duplicate"
    days = int(_get(_get(session, "metadata", {}), "days", 30))
    now = datetime.utcnow()
    previous_expiry = user.subscription_expires_at
    start = max(now, previous_expiry or now)
    expires = start + timedelta(days=days)
    user.subscription_status = "active"
    user.subscription_expires_at = expires
    safe_record(user, kind="paid", gateway=GATEWAY, method="pix",
                amount=Decimal(_get(session, "amount_total", 0)) / 100,
                currency=(_get(session, "currency") or "brl").upper(), external_id=session_id,
                paid_at=now, next_billing=expires, period="yearly" if days >= 300 else "monthly")
    preserve_bonus(user, previous_expiry)
    if live:
        record_referral_payment(user, session_id, Decimal(_get(session, "amount_total") or 0) / 100,
                                (_get(session, "currency") or "BRL").upper(), source="stripe")
    return f"pix:+{days}d"


def create_portal_session(user) -> str:
    sub = _subscription_row(user)
    if not sub or not sub.stripe_customer_id:
        raise LookupError("No Stripe customer for this user")
    session = _client().v1.billing_portal.sessions.create(params={
        "customer": sub.stripe_customer_id, "return_url": f"{_site()}/assinar",
    })
    return session.url


def cancel_for_deletion(user) -> None:
    """Stops every Stripe subscription of an account about to be erased. Raises if Stripe can't be reached."""
    sub = _subscription_row(user)
    if not sub or not sub.stripe_customer_id:
        return
    client = _client()
    for subscription in client.v1.subscriptions.list(params={"customer": sub.stripe_customer_id, "limit": 100}).data:
        client.v1.subscriptions.cancel(subscription.id)


# ---------------------------------------------------------------------------
# Webhook
# ---------------------------------------------------------------------------

def construct_event(payload: bytes, signature: str):
    secret = os.getenv("STRIPE_WEBHOOK_SECRET")
    if not secret:
        raise StripeNotConfigured("STRIPE_WEBHOOK_SECRET is not set")
    return stripe.Webhook.construct_event(payload, signature, secret)


def _user_for(obj) -> User | None:
    meta = _get(obj, "metadata", {}) or {}
    invoice_meta = _get(_get(_get(obj, "parent", {}), "subscription_details", {}), "metadata", {})
    for candidate in (_get(obj, "client_reference_id"), _get(meta, "user_id"), _get(invoice_meta, "user_id")):
        if candidate:
            try:
                user = db.session.get(User, UUID(str(candidate)))
            except (ValueError, TypeError):
                user = None
            if user:
                return user
    sub_id = _get(obj, "subscription") if _get(obj, "object") != "subscription" else _get(obj, "id")
    customer = _get(obj, "customer")
    query = None
    if sub_id:
        query = Subscription.query.filter_by(stripe_subscription_id=sub_id).first()
    if not query and customer:
        query = Subscription.query.filter_by(stripe_customer_id=customer).first()
    return db.session.get(User, query.user_id) if query else None


def _period_end(subscription) -> datetime | None:
    """`current_period_end` moved to subscription items in recent API versions."""
    if _get(subscription, "status") == "trialing" and _get(subscription, "trial_end"):
        return _dt(_get(subscription, "trial_end"))
    if _get(subscription, "current_period_end"):
        return _dt(_get(subscription, "current_period_end"))
    items = _get(_get(subscription, "items", {}), "data", []) or []
    ends = [_get(i, "current_period_end") for i in items if _get(i, "current_period_end")]
    return _dt(max(ends)) if ends else None


def _method(subscription) -> str | None:
    pm = _get(subscription, "default_payment_method")
    pm_type = _get(pm, "type") if isinstance(pm, (dict, stripe.StripeObject)) else None
    return "pix" if pm_type == "pix" else "credit_card" if pm_type else None


def _apply_subscription(user, subscription) -> str:
    status = _get(subscription, "status")
    expires = _period_end(subscription)
    row = _subscription_row(user)
    if row:
        row.stripe_subscription_id = _get(subscription, "id") or row.stripe_subscription_id
        row.stripe_customer_id = _get(subscription, "customer") or row.stripe_customer_id
    common = dict(gateway=GATEWAY, method=_method(subscription), subscription_external_id=_get(subscription, "id"))

    if status in ACTIVE:
        previous_expiry = user.subscription_expires_at
        canceling = bool(_get(subscription, "cancel_at_period_end") or _get(subscription, "cancel_at"))
        user.subscription_status = "canceled" if canceling else "active"  # canceled keeps access until expiry
        extend_to(user, expires)
        safe_record(user, kind="canceled" if canceling else "paid", next_billing=expires, record_payment=False, **common)
        preserve_bonus(user, previous_expiry)
        return "canceling" if canceling else status
    if status == "past_due":
        user.subscription_status = "past_due"
        safe_record(user, kind="late", **common)
        return "past_due"
    if status in ENDED:
        previous_expiry = user.subscription_expires_at
        user.subscription_status = "canceled"
        end_period(user, expires, _dt(_get(subscription, "ended_at")))
        if row:
            row.stripe_subscription_id = None  # over: the person may buy again (the customer id stays)
        safe_record(user, kind="expired", **common)
        preserve_bonus(user, previous_expiry)
        return "ended"
    return f"ignored-status:{status}"  # incomplete, paused…


def apply_stripe_event(event, client: stripe.StripeClient | None = None) -> str:
    etype = _get(event, "type")
    obj = _get(_get(event, "data", {}), "object", {})

    if etype in ("checkout.session.completed", "checkout.session.async_payment_succeeded") and \
            _get(_get(obj, "metadata", {}), "kind") == "pix_prepaid":
        return _grant_pix_prepaid(obj, live=_get(event, "livemode") is not False)
    if etype == "checkout.session.async_payment_failed":
        return "pix:payment-failed"  # QR code expired / not paid: nothing was granted

    if etype == "checkout.session.completed":
        user = _user_for(obj)
        if not user:
            return "ignored:unknown-user"
        row = _subscription_row(user) or Subscription(user_id=user.id, plan_type="premium", currency="BRL")
        db.session.add(row)
        row.stripe_customer_id = _get(obj, "customer") or row.stripe_customer_id
        row.stripe_subscription_id = _get(obj, "subscription") or row.stripe_subscription_id
        if _get(obj, "subscription"):
            client = client or _client()
            subscription = client.v1.subscriptions.retrieve(_get(obj, "subscription"), params={"expand": ["default_payment_method"]})
            return "checkout:" + _apply_subscription(user, subscription)
        return "checkout:no-subscription"

    if etype in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted",
                 "customer.subscription.trial_will_end"):
        user = _user_for(obj)
        if not user:
            return "ignored:unknown-user"
        if not isinstance(_get(obj, "default_payment_method"), (dict, stripe.StripeObject)) and _get(obj, "default_payment_method"):
            client = client or _client()
            obj = client.v1.subscriptions.retrieve(_get(obj, "id"), params={"expand": ["default_payment_method"]})
        return _apply_subscription(user, obj)

    if etype == "invoice.paid":
        amount = Decimal(_get(obj, "amount_paid", 0)) / 100
        if amount <= 0:
            return "ignored:zero-invoice"  # trial start / 100% coupon
        user = _user_for(obj) or _user_for({"customer": _get(obj, "customer")})
        if not user:
            return "ignored:unknown-user"
        lines = _get(_get(obj, "lines", {}), "data", []) or []
        period_end = max((_get(_get(l, "period", {}), "end", 0) for l in lines), default=0)
        period_start = min((_get(_get(l, "period", {}), "start", 0) for l in lines), default=0)
        period = "yearly" if period_start and period_end - period_start > 300 * 86400 else "monthly"
        sub_id = _get(_get(_get(obj, "parent", {}), "subscription_details", {}), "subscription") or _get(obj, "subscription")
        method = None
        if sub_id:
            try:
                subscription = (client or _client()).v1.subscriptions.retrieve(sub_id, params={"expand": ["default_payment_method"]})
                method = _method(subscription)
            except Exception:  # ledger detail only; never fail the webhook for it
                pass
        expires = _dt(period_end)
        previous_expiry = user.subscription_expires_at
        user.subscription_status = "active"
        extend_to(user, expires)
        safe_record(user, kind="paid", gateway=GATEWAY, method=method, amount=amount,
                    currency=(_get(obj, "currency") or "brl").upper(), external_id=_get(obj, "id"),
                    subscription_external_id=sub_id, paid_at=_dt(_get(_get(obj, "status_transitions", {}), "paid_at")),
                    next_billing=expires, period=period)
        preserve_bonus(user, previous_expiry)
        if sub_id and _get(event, "livemode") is not False:
            record_referral_payment(user, _get(obj, "id"), amount,
                                    (_get(obj, "currency") or "BRL").upper(), source="stripe")
        return "paid"

    if etype == "invoice.payment_failed":
        user = _user_for(obj) or _user_for({"customer": _get(obj, "customer")})
        if not user:
            return "ignored:unknown-user"
        user.subscription_status = "past_due"
        safe_record(user, kind="late", gateway=GATEWAY)
        return "payment-failed"

    return f"ignored:{etype}"
