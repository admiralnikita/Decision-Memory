from __future__ import annotations

import hashlib
import hmac
import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Dict


@dataclass(frozen=True)
class ApiPayInvoice:
    invoice_id: str
    status: str
    raw: Dict[str, Any]


class ApiPayError(Exception):
    pass


def _post_json(url: str, payload: Dict[str, Any], headers: Dict[str, str]) -> Dict[str, Any]:
    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(url=url, data=data, method="POST")
    for key, value in headers.items():
        request.add_header(key, value)
    request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            body = response.read().decode("utf-8")
            if not body:
                return {}
            return json.loads(body)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise ApiPayError(f"ApiPay HTTP {exc.code}: {body or exc.reason}") from exc
    except urllib.error.URLError as exc:
        raise ApiPayError(f"ApiPay network error: {exc.reason}") from exc


def create_invoice(
    *,
    base_url: str,
    api_key: str,
    amount_kzt: int,
    phone_number: str,
    external_order_id: str,
    description: str,
) -> ApiPayInvoice:
    if not base_url or not api_key:
        raise ApiPayError("ApiPay is not configured.")
    if amount_kzt <= 0:
        raise ApiPayError("amount_kzt must be > 0.")
    payload = {
        "amount": amount_kzt,
        "phone_number": phone_number,
        "external_order_id": external_order_id,
        "description": description,
    }
    response = _post_json(
        url=f"{base_url.rstrip('/')}/invoices",
        payload=payload,
        headers={"Authorization": f"Bearer {api_key}"},
    )
    invoice_id = str(response.get("invoice_id") or "")
    if not invoice_id:
        raise ApiPayError("ApiPay returned empty invoice_id.")
    return ApiPayInvoice(
        invoice_id=invoice_id,
        status=str(response.get("status") or "created"),
        raw=response,
    )


def verify_webhook_signature(*, raw_body: bytes, signature: str, secret: str) -> bool:
    if not signature or not secret:
        return False
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(digest, signature)

