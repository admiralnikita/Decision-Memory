import datetime

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.db.models import Avg, Count, F, Q, OuterRef, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny, IsAuthenticated

from myapp.models import (
    DecisionQualitySnapshot,
    DNARecord,
    DNAUsage,
    Event,
    Notification,
    Team,
    TeamInvitation,
    TeamMembership,
    TeamSettings,
)
from myapp.serializers import (
    NotificationSerializer,
    TeamInvitationSerializer,
    TeamMemberSerializer,
    TeamSerializer,
    TeamSettingsSerializer,
)
from myapp.services.decision_debt import (
    calculate_decision_debt,
    calculate_decision_debt_trend,
    ensure_debt_notifications,
)
from myapp.services.decision_patterns import detect_decision_patterns
from myapp.services.decision_quality import calculate_decision_quality
from myapp.services.review_inbox import build_review_inbox
from myapp.services.subscription_plans import (
    assert_member_limit,
    assert_plan_feature,
)
from myapp.services.billing import create_checkout, confirm_checkout
from myapp.services.decision_sla import (
    build_sla_summary,
    ensure_due_soon_notifications,
    ensure_overdue_escalations,
    ensure_overdue_notifications,
)
from myapp.views.common import _resolve_request_team
from myapp.policies import (
    can_manage_billing,
    can_create_share_link,
    can_invite_member,
    can_update_team_settings,
)
from myapp.services.audit import log_event
from myapp.throttles import BillingThrottle, ShareLinkThrottle
from myapp.permissions import IsTeamMember


class TeamViewSet(viewsets.ModelViewSet):
    serializer_class = TeamSerializer

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return Team.objects.none()
        return Team.objects.filter(memberships__user=user).distinct()

    def perform_create(self, serializer):
        user = self.request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        team = serializer.save()
        TeamMembership.objects.create(user=user, team=team, role="OWNER")


class TeamSettingsView(APIView):
    """
    GET /api/teams/{team_id}/settings/
    PATCH /api/teams/{team_id}/settings/
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        settings_obj, _ = TeamSettings.objects.get_or_create(team=membership.team)
        serializer = TeamSettingsSerializer(settings_obj)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        if not can_update_team_settings(membership):
            raise PermissionDenied("Only team owners can update settings.")
        settings_obj, _ = TeamSettings.objects.get_or_create(team=membership.team)
        incoming = request.data or {}
        requested_plan = (incoming.get("plan") or "").strip().lower()
        if requested_plan and requested_plan != settings_obj.plan:
            if requested_plan != "free":
                raise PermissionDenied("Paid plan upgrades must go through billing checkout.")
            settings_obj.plan = "free"
            settings_obj.save(update_fields=["plan", "updated_at"])
        governance_keys = {
            "governance_enabled",
            "min_evaluated_decisions",
            "risk_escalation_weeks",
            "executive_only_insights",
        }
        if any(key in incoming for key in governance_keys):
            assert_plan_feature(
                membership.team,
                "governance",
                "Governance settings are available on Pro and Premium plans.",
            )
        serializer = TeamSettingsSerializer(settings_obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)


class TeamInviteView(APIView):
    """
    POST /api/teams/{team_id}/invites/
    Creates a pending invitation and notifies the user if they exist.
    """
    def post(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        if not can_invite_member(membership):
            raise PermissionDenied("Only team owners can invite members.")
        assert_member_limit(membership.team)
        email = (request.data.get("email") or "").strip().lower()
        if not email:
            return Response({"error": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)

        invite, created = TeamInvitation.objects.get_or_create(
            team=membership.team,
            email=email,
            status="PENDING",
            defaults={"invited_by": user},
        )
        if not created and invite.invited_by_id is None:
            invite.invited_by = user
            invite.save(update_fields=["invited_by"])

        target_user = get_user_model().objects.filter(email__iexact=email).first()
        if target_user:
            Notification.objects.get_or_create(
                user=target_user,
                invite=invite,
                defaults={
                    "kind": "INVITE",
                    "title": f"Team invitation: {membership.team.name}",
                    "message": f"You were invited to join {membership.team.name}.",
                    "data": {"team_id": membership.team.id, "team_name": membership.team.name},
                },
            )

        serializer = TeamInvitationSerializer(invite)
        return Response(serializer.data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class TeamMembersView(APIView):
    """
    GET /api/teams/{team_id}/members/
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        members = TeamMembership.objects.filter(team_id=team_id).select_related("user")
        serializer = TeamMemberSerializer(members, many=True)
        return Response({"results": serializer.data}, status=status.HTTP_200_OK)


class NotificationListView(APIView):
    """
    GET /api/notifications/?status=active|resolved|all&unread=1
    """
    def get(self, request):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        ensure_overdue_notifications(user)
        ensure_due_soon_notifications(user)
        status_param = (request.query_params.get("status") or "active").lower()
        unread = request.query_params.get("unread")
        qs = Notification.objects.filter(user=user)
        if status_param == "active":
            qs = qs.filter(status="ACTIVE")
        elif status_param == "resolved":
            qs = qs.filter(status="RESOLVED")
        if unread in ("1", "true", "yes"):
            qs = qs.filter(is_read=False)
        qs = qs.order_by("-created_at")
        serializer = NotificationSerializer(qs, many=True)
        return Response({"results": serializer.data}, status=status.HTTP_200_OK)


class NotificationMarkAllReadView(APIView):
    """
    POST /api/notifications/mark-all-read/
    """
    def post(self, request):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        Notification.objects.filter(user=user, is_read=False).update(is_read=True)
        return Response({"status": "OK"}, status=status.HTTP_200_OK)


class NotificationActionView(APIView):
    """
    POST /api/notifications/{pk}/{action}/
    action: accept | decline | read
    """
    def post(self, request, pk, action):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        notification = get_object_or_404(Notification, pk=pk, user=user)
        if action == "read":
            if not notification.is_read:
                notification.is_read = True
                notification.save(update_fields=["is_read"])
            return Response({"status": "READ"}, status=status.HTTP_200_OK)
        if notification.kind != "INVITE" or not notification.invite:
            return Response({"error": "Unsupported notification type."}, status=status.HTTP_400_BAD_REQUEST)
        invite = notification.invite
        if action == "accept":
            if invite.status == "PENDING":
                assert_member_limit(invite.team)
                TeamMembership.objects.get_or_create(user=user, team=invite.team, defaults={"role": "MEMBER"})
                invite.status = "ACCEPTED"
                invite.responded_at = timezone.now()
                invite.save(update_fields=["status", "responded_at"])
            notification.is_read = True
            notification.status = "RESOLVED"
            notification.resolved_at = timezone.now()
            notification.save(update_fields=["is_read", "status", "resolved_at"])
            return Response({"status": "ACCEPTED"}, status=status.HTTP_200_OK)
        if action == "decline":
            if invite.status == "PENDING":
                invite.status = "DECLINED"
                invite.responded_at = timezone.now()
                invite.save(update_fields=["status", "responded_at"])
            notification.is_read = True
            notification.status = "RESOLVED"
            notification.resolved_at = timezone.now()
            notification.save(update_fields=["is_read", "status", "resolved_at"])
            return Response({"status": "DECLINED"}, status=status.HTTP_200_OK)
        return Response({"error": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)


class DecisionPatternsView(APIView):
    """
    GET /api/decision-patterns/
    Returns aggregated risky decision patterns.
    """
    def get(self, request):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        patterns = detect_decision_patterns(team=team)
        priority = {"HIGH": 0, "MEDIUM": 1}
        trend_priority = {"WORSENING": 0, "IMPROVING": 1, "STABLE": 2, "INSUFFICIENT_DATA": 3}
        patterns.sort(
            key=lambda item: (
                priority.get(item.get("risk_level"), 2),
                trend_priority.get(item.get("trend"), 9),
                -item.get("occurrences", 0),
            )
        )
        return Response(patterns, status=status.HTTP_200_OK)


class TeamDecisionQualityView(APIView):
    """
    GET /api/teams/{team_id}/decision-quality/
    Returns an aggregated decision quality score for the team.
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        date_from = request.query_params.get("date_from")
        date_to = request.query_params.get("date_to")
        from_value = None
        to_value = None
        if date_from or date_to:
            try:
                if date_from:
                    from_value = datetime.date.fromisoformat(date_from)
                if date_to:
                    to_value = datetime.date.fromisoformat(date_to)
            except ValueError:
                return Response(
                    {"error": "Invalid date_from/date_to format. Use YYYY-MM-DD."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        payload = calculate_decision_quality(membership.team, date_from=from_value, date_to=to_value)
        return Response(payload, status=status.HTTP_200_OK)


class TeamReviewInboxView(APIView):
    """
    GET /api/teams/{team_id}/review-inbox/
    Prioritized queue of decisions that require follow-up.
    """

    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        return Response(build_review_inbox(membership.team), status=status.HTTP_200_OK)


class TeamDecisionDebtView(APIView):
    """
    GET /api/teams/{team_id}/decision-debt/
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        payload = calculate_decision_debt(membership.team)
        try:
            ensure_debt_notifications(membership.team)
        except Exception:
            pass
        return Response(payload, status=status.HTTP_200_OK)


class TeamDecisionDebtTrendView(APIView):
    """
    GET /api/teams/{team_id}/decision-debt/trend/?weeks=8
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        weeks_raw = request.query_params.get("weeks")
        try:
            weeks = int(weeks_raw) if weeks_raw else 8
        except ValueError:
            weeks = 8
        weeks = max(4, min(12, weeks))
        payload = calculate_decision_debt_trend(membership.team, weeks=weeks)
        return Response({"items": payload}, status=status.HTTP_200_OK)


class TeamDecisionSlaSummaryView(APIView):
    """
    GET /api/teams/{team_id}/decision-sla/summary/
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        ensure_overdue_escalations(membership.team)
        payload = build_sla_summary(membership.team)
        return Response(payload, status=status.HTTP_200_OK)


class TeamDecisionQualityHistoryView(APIView):
    """
    GET /api/teams/{team_id}/decision-quality/history/?period=weekly&limit=12
    Returns stored Decision Quality Score snapshots.
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")

        period = request.query_params.get("period", "weekly")
        if period != "weekly":
            return Response({"error": "Only weekly period is supported."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            limit = int(request.query_params.get("limit", 12))
        except (TypeError, ValueError):
            limit = 12
        limit = max(1, min(52, limit))

        date_from = request.query_params.get("date_from")
        date_to = request.query_params.get("date_to")
        queryset = DecisionQualitySnapshot.objects.filter(team=membership.team)
        if date_from or date_to:
            try:
                if date_from:
                    date_from_value = datetime.date.fromisoformat(date_from)
                    queryset = queryset.filter(period_start__gte=date_from_value)
                if date_to:
                    date_to_value = datetime.date.fromisoformat(date_to)
                    queryset = queryset.filter(period_end__lte=date_to_value)
            except ValueError:
                return Response({"error": "Invalid date_from/date_to format. Use YYYY-MM-DD."}, status=status.HTTP_400_BAD_REQUEST)

        queryset = queryset.order_by("-period_start")[:limit]
        items = [
            {
                "period_start": snapshot.period_start.isoformat(),
                "period_end": snapshot.period_end.isoformat(),
                "level": snapshot.level,
                "summary": snapshot.summary,
                "signals": snapshot.signals,
            }
            for snapshot in reversed(list(queryset))
        ]
        return Response(
            {
                "team_id": membership.team.id,
                "period": "weekly",
                "items": items,
            },
            status=status.HTTP_200_OK,
        )


class TeamShareLinkView(APIView):
    """
    POST /api/teams/{team_id}/share-links/
    Create a time-limited signed link for read-only executive access.
    """
    throttle_classes = [ShareLinkThrottle]

    def post(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        if not can_create_share_link(membership):
            raise PermissionDenied("Only team owners can create share links.")
        assert_plan_feature(
            membership.team,
            "share_links",
            "Share links are available on Pro and Premium plans.",
        )
        if getattr(membership.team, "settings", None) and not membership.team.settings.allow_share_links:
            raise PermissionDenied("Share links are disabled for this team.")

        ttl_hours = request.data.get("ttl_hours", 168)
        try:
            ttl_hours = int(ttl_hours)
        except (TypeError, ValueError):
            return Response({"error": "ttl_hours must be an integer."}, status=status.HTTP_400_BAD_REQUEST)
        ttl_hours = max(1, min(720, ttl_hours))

        expires_at = timezone.now() + datetime.timedelta(hours=ttl_hours)
        payload = {
            "team_id": membership.team.id,
            "scope": "read_only",
            "exp": expires_at.isoformat(),
        }
        token = signing.dumps(payload, salt="share-ro")
        frontend_base = getattr(settings, "FRONTEND_BASE_URL", "http://localhost:5173")
        url = f"{frontend_base.rstrip('/')}/share/ro/{token}"
        log_event(
            team=membership.team,
            actor=request.user,
            action="SHARE_LINK",
            object_type="Team",
            object_id=membership.team.id,
            payload={"expires_at": expires_at.isoformat()},
        )
        return Response(
            {
                "url": url,
                "expires_at": expires_at.isoformat(),
            },
            status=status.HTTP_200_OK,
        )


class TeamSubscriptionCheckoutView(APIView):
    """
    POST /api/teams/{team_id}/billing/checkout/
    Creates a checkout session for upgrading team plan.
    """
    throttle_classes = [BillingThrottle]

    def post(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        if not can_manage_billing(membership):
            raise PermissionDenied("Only team owners can manage billing.")

        target_plan = (request.data.get("plan") or "").strip().lower()
        frontend_base = getattr(settings, "FRONTEND_BASE_URL", "http://localhost:5173")
        result = create_checkout(
            team=membership.team,
            user=user,
            target_plan=target_plan,
            frontend_base_url=frontend_base,
        )
        log_event(
            team=membership.team,
            actor=user,
            action="BILLING",
            object_type="SubscriptionPurchase",
            object_id=result.purchase.id,
            payload={"plan": result.purchase.target_plan, "status": result.purchase.status},
        )
        return Response(
            {
                "purchase_id": result.purchase.id,
                "plan": result.purchase.target_plan,
                "amount_usd": result.purchase.amount_usd,
                "currency": result.purchase.currency,
                "checkout_token": result.purchase.checkout_token,
                "checkout_url": result.checkout_url,
                "status": result.purchase.status,
                "provider": result.provider,
                "provider_payload": result.provider_payload,
            },
            status=status.HTTP_201_CREATED,
        )


class TeamSubscriptionConfirmView(APIView):
    """
    POST /api/teams/{team_id}/billing/confirm/
    Confirms checkout session and upgrades team plan.
    """
    throttle_classes = [BillingThrottle]

    def post(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        if not can_manage_billing(membership):
            raise PermissionDenied("Only team owners can manage billing.")

        checkout_token = (request.data.get("checkout_token") or "").strip()
        if not checkout_token:
            return Response({"error": "checkout_token is required."}, status=status.HTTP_400_BAD_REQUEST)
        external_payment_id = (request.data.get("payment_id") or "").strip()

        purchase = confirm_checkout(
            team=membership.team,
            checkout_token=checkout_token,
            external_payment_id=external_payment_id,
        )
        settings_obj, _ = TeamSettings.objects.get_or_create(team=membership.team)
        log_event(
            team=membership.team,
            actor=user,
            action="BILLING",
            object_type="SubscriptionPurchase",
            object_id=purchase.id,
            payload={"plan": purchase.target_plan, "status": purchase.status},
        )
        return Response(
            {
                "purchase_id": purchase.id,
                "status": purchase.status,
                "plan": settings_obj.plan,
                "confirmed_at": purchase.confirmed_at.isoformat() if purchase.confirmed_at else None,
            },
            status=status.HTTP_200_OK,
        )


class ShareReadOnlyView(APIView):
    """
    GET /api/share/ro/{token}/
    Returns read-only executive insights payload for a signed token.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, token):
        try:
            # Timestamped signature check limits replay lifetime even if payload is modified.
            payload = signing.loads(token, salt="share-ro", max_age=720 * 3600)
        except signing.SignatureExpired:
            return Response({"error": "Share token expired."}, status=status.HTTP_403_FORBIDDEN)
        except signing.BadSignature:
            return Response({"error": "Invalid share token."}, status=status.HTTP_403_FORBIDDEN)
        if payload.get("scope") != "read_only":
            return Response({"error": "Invalid share scope."}, status=status.HTTP_403_FORBIDDEN)
        exp_raw = payload.get("exp")
        try:
            expires_at = datetime.datetime.fromisoformat(exp_raw)
            if timezone.is_naive(expires_at):
                expires_at = timezone.make_aware(expires_at, timezone.get_current_timezone())
        except (TypeError, ValueError):
            return Response({"error": "Invalid share token."}, status=status.HTTP_403_FORBIDDEN)
        if timezone.now() >= expires_at:
            return Response({"error": "Share token expired."}, status=status.HTTP_403_FORBIDDEN)

        team_id = payload.get("team_id")
        team = Team.objects.filter(id=team_id).first()
        if not team:
            return Response({"error": "Team not found."}, status=status.HTTP_404_NOT_FOUND)

        dqs_payload = calculate_decision_quality(team)
        snapshots = (
            DecisionQualitySnapshot.objects.filter(team=team)
            .order_by("-period_start")[:8]
        )
        trend_items = [
            {
                "period_start": snapshot.period_start.isoformat(),
                "period_end": snapshot.period_end.isoformat(),
                "level": snapshot.level,
            }
            for snapshot in reversed(list(snapshots))
        ]

        patterns = detect_decision_patterns(team=team)
        risk_priority = {"HIGH": 0, "MEDIUM": 1}
        patterns.sort(
            key=lambda item: (
                risk_priority.get(item.get("risk_level"), 2),
                -item.get("occurrences", 0),
                item.get("avg_score", 0),
            )
        )
        top_risks = patterns[:3]

        return Response(
            {
                "team_id": team.id,
                "dqs": dqs_payload,
                "trend": trend_items,
                "top_risks": top_risks,
            },
            status=status.HTTP_200_OK,
        )
