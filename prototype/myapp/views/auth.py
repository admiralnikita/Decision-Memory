import base64
import json
import logging
import urllib.error
import urllib.parse
import urllib.request

from allauth.account.models import EmailConfirmation, EmailConfirmationHMAC
from allauth.socialaccount.models import SocialAccount
from django.conf import settings
from django.contrib.auth import get_user_model
from django.http import HttpResponseRedirect
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from myapp.throttles import SocialLoginThrottle

logger = logging.getLogger(__name__)


def _is_allowed_redirect_uri(redirect_uri: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(redirect_uri)
    except Exception:
        return False
    if parsed.scheme not in {"http", "https"}:
        return False
    if not parsed.hostname:
        return False

    configured_origin = getattr(settings, "FRONTEND_BASE_URL", "")
    configured_host = urllib.parse.urlparse(configured_origin).hostname if configured_origin else None
    allowed_hosts = {"localhost", "127.0.0.1"}
    if configured_host:
        allowed_hosts.add(configured_host)

    if parsed.hostname not in allowed_hosts:
        return False
    if parsed.scheme != "https" and parsed.hostname not in {"localhost", "127.0.0.1"}:
        return False
    return True


def _http_post_form(url, data, headers=None):
    payload = urllib.parse.urlencode(data).encode("utf-8")
    request = urllib.request.Request(url, data=payload, headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8") if exc.fp else ""
        logger.error("HTTP POST error %s %s: %s", url, exc.code, body)
        raise ValueError(body or f"HTTP error {exc.code}") from exc


def _http_get_json(url, headers=None):
    request = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8") if exc.fp else ""
        logger.error("HTTP GET error %s %s: %s", url, exc.code, body)
        raise ValueError(body or f"HTTP error {exc.code}") from exc


def _exchange_github_code(code, redirect_uri):
    client_id = getattr(settings, "GITHUB_CLIENT_ID", None)
    client_secret = getattr(settings, "GITHUB_CLIENT_SECRET", None)
    if not client_id or not client_secret:
        raise ValueError("GitHub OAuth is not configured.")
    token_data = _http_post_form(
        "https://github.com/login/oauth/access_token",
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "code": code,
            "redirect_uri": redirect_uri,
        },
        headers={"Accept": "application/json"},
    )
    access_token = token_data.get("access_token")
    if not access_token:
        raise ValueError("Failed to obtain GitHub access token.")
    return access_token


def _get_github_identity(access_token):
    profile = _http_get_json(
        "https://api.github.com/user",
        headers={"Authorization": f"Bearer {access_token}", "User-Agent": "event-dna-engine"},
    )
    email = profile.get("email")
    if not email:
        emails = _http_get_json(
            "https://api.github.com/user/emails",
            headers={"Authorization": f"Bearer {access_token}", "User-Agent": "event-dna-engine"},
        )
        if isinstance(emails, list):
            primary = next((item for item in emails if item.get("primary") and item.get("verified")), None)
            email = (primary or (emails[0] if emails else None) or {}).get("email")
    uid = str(profile.get("id") or "")
    if not uid:
        raise ValueError("GitHub identity missing user id.")
    if not email:
        raise ValueError("GitHub identity missing email.")
    return {"uid": uid, "email": email}


def _exchange_google_code(code, redirect_uri):
    client_id = getattr(settings, "GOOGLE_CLIENT_ID", None)
    client_secret = getattr(settings, "GOOGLE_CLIENT_SECRET", None)
    if not client_id or not client_secret:
        raise ValueError("Google OAuth is not configured.")
    token_data = _http_post_form(
        "https://oauth2.googleapis.com/token",
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "code": code,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        },
    )
    if not token_data.get("access_token"):
        raise ValueError("Failed to obtain Google access token.")
    return token_data


def _get_google_identity(token_payload):
    access_token = token_payload.get("access_token")
    profile = _http_get_json(
        "https://openidconnect.googleapis.com/v1/userinfo",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    uid = str(profile.get("sub") or "")
    email = profile.get("email")
    if not uid:
        raise ValueError("Google identity missing user id.")
    if not email:
        raise ValueError("Google identity missing email.")
    return {"uid": uid, "email": email}


def _exchange_apple_code(code, redirect_uri):
    client_id = getattr(settings, "APPLE_CLIENT_ID", None)
    client_secret = getattr(settings, "APPLE_CLIENT_SECRET", None)
    if not client_id or not client_secret:
        raise ValueError("Apple OAuth is not configured.")
    token_data = _http_post_form(
        "https://appleid.apple.com/auth/token",
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "code": code,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        },
    )
    if not token_data.get("id_token"):
        raise ValueError("Failed to obtain Apple identity token.")
    return token_data


def _decode_jwt_payload(token):
    payload = token.split(".")[1]
    padded = payload + "=" * (-len(payload) % 4)
    return json.loads(base64.urlsafe_b64decode(padded.encode("utf-8")).decode("utf-8"))


def _get_apple_identity(token_payload):
    id_token = token_payload.get("id_token")
    payload = _decode_jwt_payload(id_token)
    uid = str(payload.get("sub") or "")
    email = payload.get("email")
    if not uid:
        raise ValueError("Apple identity missing user id.")
    return {"uid": uid, "email": email}


def _get_or_create_user(identity, provider):
    User = get_user_model()
    email = identity.get("email")
    uid = identity["uid"]
    if email:
        user = User.objects.filter(email__iexact=email).first()
        if user:
            return user
    base_username = (email.split("@")[0] if email else f"{provider}_{uid}").lower()
    username = _unique_username(User, base_username)
    user = User.objects.create_user(username=username, email=email or "", password=None)
    return user


def _unique_username(User, base_username):
    candidate = base_username[:150]
    suffix = 1
    while User.objects.filter(username=candidate).exists():
        candidate = f"{base_username[:140]}_{suffix}"
        suffix += 1
    return candidate


class SocialLoginView(APIView):
    """
    POST /api/auth/social/login/
    Exchanges provider OAuth code for JWT tokens.
    """
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [SocialLoginThrottle]

    def post(self, request):
        provider = request.data.get("provider")
        code = request.data.get("code")
        redirect_uri = request.data.get("redirect_uri")

        if provider not in {"github", "google", "apple"}:
            return Response({"error": "Unsupported provider."}, status=status.HTTP_400_BAD_REQUEST)
        if not code or not redirect_uri:
            return Response({"error": "Missing code or redirect_uri."}, status=status.HTTP_400_BAD_REQUEST)
        if not _is_allowed_redirect_uri(redirect_uri):
            return Response({"error": "Invalid redirect_uri."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            if provider == "github":
                access_token = _exchange_github_code(code, redirect_uri)
                identity = _get_github_identity(access_token)
            elif provider == "google":
                token_payload = _exchange_google_code(code, redirect_uri)
                identity = _get_google_identity(token_payload)
            else:
                token_payload = _exchange_apple_code(code, redirect_uri)
                identity = _get_apple_identity(token_payload)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            logger.exception("Unexpected social login error for provider=%s", provider)
            return Response({"error": "Social login failed."}, status=status.HTTP_400_BAD_REQUEST)

        user = _get_or_create_user(identity, provider)
        social, created = SocialAccount.objects.get_or_create(
            provider=provider,
            uid=identity["uid"],
            defaults={
                "user": user,
                "extra_data": {"email": identity.get("email")},
            },
        )
        if not created and social.user_id != user.id:
            user = social.user

        if not user.is_active:
            return Response(
                {"error": "Account inactive. Please confirm your email."},
                status=status.HTTP_403_FORBIDDEN,
            )
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": {"id": user.id, "email": user.email, "username": user.username},
                "provider": provider,
            },
            status=status.HTTP_200_OK,
        )


class AccountInactiveView(APIView):
    """
    GET /api/auth/account-inactive/
    Returned when a user is inactive and must confirm email.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(
            {"detail": "Account inactive. Please confirm your email."},
            status=status.HTTP_403_FORBIDDEN,
        )


class AccountConfirmEmailView(APIView):
    """
    GET /api/auth/registration/account-confirm-email/<key>/
    Confirms email without rendering templates.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, key):
        confirmation = EmailConfirmationHMAC.from_key(key)
        if not confirmation:
            confirmation = EmailConfirmation.objects.filter(key=key).first()
        if not confirmation:
            return Response({"detail": "Invalid or expired key."}, status=status.HTTP_400_BAD_REQUEST)
        confirmation.confirm(request)
        frontend_base = getattr(settings, "FRONTEND_BASE_URL", "http://localhost:5173").rstrip("/")
        return HttpResponseRedirect(f"{frontend_base}/decision-memory/login")
