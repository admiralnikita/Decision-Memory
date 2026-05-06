import secrets
from dataclasses import dataclass

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from myapp.models import SubscriptionPurchase, TeamSettings
from myapp.services.apipay import ApiPayError, create_invoice


PLAN_PRICES_USD = {
    "pro": 20,
    "premium": 30,
}


@dataclass(frozen=True)
class CheckoutResult:
    purchase: SubscriptionPurchase
    checkout_url: str
    provider: str
    provider_payload: dict


def create_checkout(*, team, user, target_plan: str, frontend_base_url: str) -> CheckoutResult:
    if target_plan not in PLAN_PRICES_USD:
        raise ValidationError("Only pro or premium plans can be purchased.")

    settings_obj, _ = TeamSettings.objects.get_or_create(team=team)
    if settings_obj.plan == target_plan:
        raise ValidationError("Team is already on this plan.")

    provider = getattr(settings, "BILLING_PROVIDER", "internal")
    token = secrets.token_urlsafe(24)
    purchase = SubscriptionPurchase.objects.create(
        team=team,
        initiated_by=user,
        target_plan=target_plan,
        amount_usd=PLAN_PRICES_USD[target_plan],
        currency="USD",
        provider=provider,
        status="CREATED",
        checkout_token=token,
    )
    checkout_url = f"{frontend_base_url.rstrip('/')}/decision-memory/settings/subscription?checkout={token}"
    provider_payload = {}
    if provider == "apipay":
        try:
            invoice = create_invoice(
                base_url=getattr(settings, "APIPAY_BASE_URL", ""),
                api_key=getattr(settings, "APIPAY_API_KEY", ""),
                amount_kzt=PLAN_PRICES_USD[target_plan] * 500,
                phone_number=str(getattr(user, "username", "") or getattr(user, "email", "") or team.id),
                external_order_id=token,
                description=f"{team.name} plan upgrade to {target_plan}",
            )
            provider_payload = {
                "invoice_id": invoice.invoice_id,
                "invoice_status": invoice.status,
                "raw": invoice.raw,
            }
        except ApiPayError as exc:
            purchase.status = "FAILED"
            purchase.save(update_fields=["status", "updated_at"])
            raise ValidationError(str(exc)) from exc
    return CheckoutResult(
        purchase=purchase,
        checkout_url=checkout_url,
        provider=provider,
        provider_payload=provider_payload,
    )


def confirm_checkout(*, team, checkout_token: str, external_payment_id: str = "") -> SubscriptionPurchase:
    purchase = SubscriptionPurchase.objects.filter(team=team, checkout_token=checkout_token).first()
    if not purchase:
        raise ValidationError("Checkout session not found.")

    if purchase.status == "CONFIRMED":
        return purchase

    if purchase.status != "CREATED":
        raise ValidationError("Checkout session is not active.")

    with transaction.atomic():
        purchase = SubscriptionPurchase.objects.select_for_update().get(pk=purchase.pk)
        if purchase.status == "CONFIRMED":
            return purchase
        if purchase.status != "CREATED":
            raise ValidationError("Checkout session is not active.")
        if purchase.provider != "internal" and not external_payment_id:
            raise ValidationError("payment_id is required to confirm external checkout.")

        settings_obj, _ = TeamSettings.objects.get_or_create(team=team)
        settings_obj.plan = purchase.target_plan
        settings_obj.save(update_fields=["plan", "updated_at"])

        purchase.status = "CONFIRMED"
        purchase.confirmed_at = timezone.now()
        purchase.external_payment_id = (external_payment_id or "").strip()
        purchase.save(update_fields=["status", "confirmed_at", "external_payment_id", "updated_at"])

    return purchase
