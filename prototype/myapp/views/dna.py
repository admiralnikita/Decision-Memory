import datetime

from django.contrib.auth import get_user_model
from django.db.models import Avg, Count, F, Q, OuterRef, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated

from myapp import reasoning as dna_reasoning
from myapp.models import DNARecord, DNAUsage, Event, Team, TeamMembership
from myapp.serializers import (
    DNACaptureRequestSerializer,
    DNARecordSerializer,
    DNAReplicateRequestSerializer,
    DNAUsageSerializer,
    EventSerializer,
)
from myapp.services import build_risk_warning
from myapp.views.common import _require_team, _resolve_request_team, _require_team_membership
from myapp.policies import can_manage_events, can_update_usage_sensitive, can_view_history
from myapp.services.audit import log_event
from myapp.throttles import DNACaptureThrottle, DNAReplicateThrottle, DNASimulateThrottle
from myapp.permissions import IsTeamMember
from myapp import services
from myapp.services.playbooks import build_launch_readiness_playbook, apply_playbook_to_context
from myapp.services.subscription_plans import assert_context_limit, assert_simulation_limit


class EventViewSet(viewsets.ModelViewSet):
    serializer_class = EventSerializer
    permission_classes = [IsAuthenticated, IsTeamMember]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _resolve_request_team(request)

    def get_queryset(self):
        team = getattr(self.request, "team", None)
        if team is None:
            team = _resolve_request_team(self.request)
        if not team:
            return Event.objects.none()
        return Event.objects.filter(team=team)

    def perform_create(self, serializer):
        request = getattr(self, "request", None)
        user = getattr(request, "user", None)
        team = None
        if getattr(request, "team", None):
            team = request.team
        elif user and user.is_authenticated:
            membership = TeamMembership.objects.filter(user=user).select_related("team").first()
            if membership:
                team = membership.team
        if team is None:
            raise PermissionDenied("Team membership required to create events.")
        membership = getattr(request, "team_membership", None)
        if not can_manage_events(membership):
            raise PermissionDenied("Only team owners can create events.")
        assert_context_limit(team)
        serializer.save(team=team)

    def update(self, request, *args, **kwargs):
        membership = _require_team_membership(request)
        if not can_manage_events(membership):
            raise PermissionDenied("Only team owners can update events.")
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        membership = _require_team_membership(request)
        if not can_manage_events(membership):
            raise PermissionDenied("Only team owners can delete events.")
        return super().destroy(request, *args, **kwargs)


class DNACaptureView(APIView):
    """
    POST /api/events/{pk}/capture/
    Принимает текст, вызывает AI, сохраняет прошлые решения (DNARecords).
    Доступно только для исторических контекстов (is_completed=True).
    """
    permission_classes = [IsAuthenticated, IsTeamMember]
    throttle_classes = [DNACaptureThrottle]

    def post(self, request, pk):
        team = _require_team(request)
        source_event = get_object_or_404(Event, pk=pk)
        if source_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")

        serializer = DNACaptureRequestSerializer(
            data=request.data,
            context={"source_event": source_event},
        )
        serializer.is_valid(raise_exception=True)
        raw_text = serializer.validated_data["raw_text"]

        created_records, skipped_count = services.capture_dna_from_text(source_event, raw_text)
        log_event(
            team=team,
            actor=request.user,
            action="CAPTURE",
            object_type="Event",
            object_id=source_event.id,
            payload={
                "processed_records": len(created_records),
                "skipped_count": skipped_count,
            },
        )

        serializer = DNARecordSerializer(created_records, many=True)
        return Response(
            {
                "processed_records": len(created_records),
                "skipped_count": skipped_count,
                "records": serializer.data,
            },
            status=status.HTTP_201_CREATED,
        )


class DNASearchView(generics.ListAPIView):
    """
    GET /api/dna/search/?target_event_id=1&q=food
    Ищет релевантные прошлые решения, фильтруя по масштабу контекста.
    Работает для планирования (is_completed=False) и истории (is_completed=True).
    """
    serializer_class = DNARecordSerializer
    permission_classes = [IsAuthenticated, IsTeamMember]

    def get_queryset(self):
        team = _resolve_request_team(self.request)
        if not team:
            return DNARecord.objects.none()
        target_id = self.request.query_params.get("target_event_id")
        query = self.request.query_params.get("q")
        query_filter = None
        if query:
            query_filter = (
                Q(title__icontains=query)
                | Q(core_instruction__icontains=query)
                | Q(impact_metric__icontains=query)
                | Q(source_event__title__icontains=query)
                | Q(source_event__description__icontains=query)
            )

        if not target_id:
            return DNARecord.objects.none()

        target_event = getattr(self, "_target_event", None)
        if not target_event:
            target_event = get_object_or_404(Event, pk=target_id)
            self._target_event = target_event
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")

        target_pax = target_event.attendees_count or 0
        min_pax = target_pax * 0.5
        max_pax = target_pax * 1.5

        base_queryset = DNARecord.objects.filter(source_event__team=team)
        queryset = base_queryset

        if target_pax > 0:
            queryset = queryset.filter(source_event__attendees_count__range=(min_pax, max_pax))

        if target_event.event_format:
            queryset = queryset.filter(source_event__event_format=target_event.event_format)

        if query_filter is not None:
            queryset = queryset.filter(query_filter)

        # Keep strict relevance first, but avoid empty UX in real teams:
        # if no strict matches, fallback to all team records (still respecting query when present).
        if not queryset.exists():
            queryset = base_queryset
            if query_filter is not None:
                queryset = queryset.filter(query_filter)

        queryset = queryset.annotate(
            avg_score=Avg("usages__efficiency_score", filter=Q(usages__target_event__team=team)),
            rated_count=Count("usages__efficiency_score", filter=Q(usages__target_event__team=team)),
            outcome_reviewed_count=Count(
                "usages",
                filter=Q(
                    usages__target_event__team=team,
                    usages__outcome_status__in=["SUCCESS", "PARTIAL", "FAILED"],
                ),
            ),
            outcome_success_count=Count(
                "usages",
                filter=Q(
                    usages__target_event__team=team,
                    usages__outcome_status="SUCCESS",
                ),
            ),
        ).order_by(
            F("avg_score").desc(nulls_last=True),
            F("rated_count").desc(),
        )

        return queryset

    def list(self, request, *args, **kwargs):
        team = _resolve_request_team(self.request)
        if not team:
            return Response({"results": []}, status=status.HTTP_200_OK)
        target_id = self.request.query_params.get("target_event_id")
        if not target_id:
            return Response({"results": []}, status=status.HTTP_200_OK)

        target_event = get_object_or_404(Event, pk=target_id)
        self._target_event = target_event
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")
        queryset = self.get_queryset().select_related("source_event")
        records = list(queryset)

        enriched = []
        for record in records:
            avg_score = getattr(record, "avg_score", None)
            rated_count = int(getattr(record, "rated_count", 0) or 0)
            explanation = dna_reasoning.explain_dna_recommendation(
                target_event=target_event,
                dna_record=record,
                avg_score=avg_score,
                rated_count=rated_count,
            )
            outcome_reviewed_count = int(getattr(record, "outcome_reviewed_count", 0) or 0)
            outcome_success_count = int(getattr(record, "outcome_success_count", 0) or 0)
            scale_delta = abs(
                (target_event.attendees_count or 0) - (record.source_event.attendees_count or 0)
            )
            enriched.append(
                {
                    "record": record,
                    "avg_score": avg_score,
                    "rated_count": rated_count,
                    "explanation": explanation,
                    "priority": {"RECOMMENDED": 0, "NEUTRAL": 1, "RISKY": 2}.get(
                        explanation["status"], 1
                    ),
                    "score": explanation["score"],
                    "scale_delta": scale_delta,
                    "outcome_reviewed_count": outcome_reviewed_count,
                    "outcome_success_rate": (
                        round((outcome_success_count / outcome_reviewed_count) * 100, 1)
                        if outcome_reviewed_count
                        else None
                    ),
                    "is_fallback": (record.title or "").startswith("[FALLBACK]"),
                }
            )

        enriched.sort(
            key=lambda item: (
                item["priority"],
                item["is_fallback"],
                -item["score"],
                -item["rated_count"],
                item["scale_delta"],
                item["record"].id,
            )
        )

        sorted_records = [item["record"] for item in enriched]
        serializer = self.get_serializer(sorted_records, many=True)
        serialized = serializer.data

        by_id = {item["record"].id: item for item in enriched}
        for item in serialized:
            entry = by_id.get(item["id"])
            if not entry:
                continue
            is_risky, warning_message = services.build_risk_warning(entry["avg_score"])
            item["avg_score"] = entry["avg_score"]
            item["rated_count"] = entry["rated_count"]
            item["explanation"] = entry["explanation"]
            item["is_risky"] = is_risky
            item["warning_message"] = warning_message
            item["outcome_reviewed_count"] = entry["outcome_reviewed_count"]
            item["outcome_success_rate"] = entry["outcome_success_rate"]

        return Response({"results": serialized})


class DNADecisionHistoryView(APIView):
    """
    GET /api/dna/history/
    Returns aggregated history for past decisions (DNARecords).
    """
    def get(self, request):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        membership = getattr(request, "team_membership", None)
        if not can_view_history(membership):
            raise PermissionDenied("Insufficient permissions to view history.")
        latest_usage_qs = (
            DNAUsage.objects.filter(dna_record=OuterRef("pk"), target_event__team=team)
            .order_by("-initiated_at")
        )
        queryset = (
            DNARecord.objects.filter(source_event__team=team)
            .annotate(
                avg_score=Avg("usages__efficiency_score", filter=Q(usages__target_event__team=team)),
                reuse_count=Count("usages", filter=Q(usages__target_event__team=team)),
                latest_status=Subquery(latest_usage_qs.values("status")[:1]),
                latest_initiated_at=Subquery(latest_usage_qs.values("initiated_at")[:1]),
                latest_initiated_by=Subquery(latest_usage_qs.values("initiated_by_id")[:1]),
                latest_due_at=Subquery(latest_usage_qs.values("due_at")[:1]),
                latest_owner_id=Subquery(latest_usage_qs.values("owner_id")[:1]),
                latest_outcome_review_date=Subquery(latest_usage_qs.values("outcome_review_date")[:1]),
                latest_outcome_status=Subquery(latest_usage_qs.values("outcome_status")[:1]),
                outcome_reviewed_count=Count(
                    "usages",
                    filter=Q(usages__target_event__team=team, usages__outcome_status__in=["SUCCESS", "PARTIAL", "FAILED"]),
                ),
                outcome_success_count=Count(
                    "usages",
                    filter=Q(usages__target_event__team=team, usages__outcome_status="SUCCESS"),
                ),
            )
            .order_by(
                F("avg_score").desc(nulls_last=True),
                F("reuse_count").desc(),
                "id",
            )
        )

        user_ids = {
            user_id
            for row in queryset
            for user_id in (row.latest_initiated_by, getattr(row, "latest_owner_id", None))
            if user_id
        }
        user_map = {}
        if user_ids:
            for u in get_user_model().objects.filter(id__in=user_ids):
                user_map[u.id] = u.get_full_name() or u.get_username() or getattr(u, "email", None)

        results = []
        today = timezone.now().date()
        for record in queryset:
            avg_score = getattr(record, "avg_score", None)
            is_risky, warning_message = build_risk_warning(avg_score)
            initiated_by_name = user_map.get(record.latest_initiated_by)
            latest_due_at = getattr(record, "latest_due_at", None)
            latest_owner_name = user_map.get(getattr(record, "latest_owner_id", None))
            outcome_reviewed_count = int(getattr(record, "outcome_reviewed_count", 0) or 0)
            outcome_success_count = int(getattr(record, "outcome_success_count", 0) or 0)
            sla_status = "NO_DUE"
            if latest_due_at:
                if latest_due_at < today and record.latest_status != "EVALUATED":
                    sla_status = "OVERDUE"
                elif latest_due_at == today + timezone.timedelta(days=1):
                    sla_status = "DUE_SOON"
                else:
                    sla_status = "ON_TRACK"
            results.append(
                {
                    "id": record.id,
                    "title": record.title,
                    "category": record.category,
                    "avg_efficiency_score": avg_score,
                    "reuse_count": getattr(record, "reuse_count", 0),
                    "risk_status": "RISKY" if is_risky else "OK",
                    "warning_message": warning_message,
                    "status": record.latest_status,
                    "initiated_by_name": initiated_by_name,
                    "initiated_at": record.latest_initiated_at,
                    "latest_due_at": latest_due_at,
                    "latest_owner_name": latest_owner_name,
                    "sla_status": sla_status,
                    "latest_outcome_review_date": getattr(record, "latest_outcome_review_date", None),
                    "latest_outcome_status": getattr(record, "latest_outcome_status", "PENDING"),
                    "outcome_reviewed_count": outcome_reviewed_count,
                    "outcome_success_rate": (
                        round((outcome_success_count / outcome_reviewed_count) * 100, 1)
                        if outcome_reviewed_count
                        else None
                    ),
                }
            )

        return Response({"results": results}, status=status.HTTP_200_OK)


class DNADecisionHistoryDetailView(APIView):
    """
    GET /api/dna/history/{record_id}/
    Detail view for a specific past decision.
    """
    def get(self, request, record_id):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        membership = getattr(request, "team_membership", None)
        if not can_view_history(membership):
            raise PermissionDenied("Insufficient permissions to view history.")
        record = DNARecord.objects.filter(id=record_id, source_event__team=team).first()
        if not record:
            return Response({"error": "Decision not found."}, status=status.HTTP_404_NOT_FOUND)
        avg_score = (
            DNARecord.objects.filter(id=record_id)
            .annotate(avg_score=Avg("usages__efficiency_score"), reuse_count=Count("usages"))
            .values_list("avg_score", "reuse_count")
            .first()
        )
        avg_value = avg_score[0] if avg_score else None
        reuse_count = avg_score[1] if avg_score else 0
        is_risky, warning_message = build_risk_warning(avg_value)
        usages = (
            DNAUsage.objects.filter(dna_record=record, target_event__team=team)
            .select_related("target_event")
            .order_by("-initiated_at")
        )
        usage_payload = [
            {
                "id": usage.id,
                "status": usage.status,
                "efficiency_score": usage.efficiency_score,
                "initiated_at": usage.initiated_at,
                "target_event_title": usage.target_event.title,
                "owner_name": usage.owner.get_full_name() or usage.owner.get_username() or getattr(usage.owner, "email", None) if usage.owner else None,
                "owner_id": usage.owner_id,
                "due_at": usage.due_at,
                "expected_outcome_metric": usage.expected_outcome_metric,
                "expected_outcome_target": usage.expected_outcome_target,
                "expected_outcome_confidence": usage.expected_outcome_confidence,
                "outcome_review_date": usage.outcome_review_date,
                "outcome_status": usage.outcome_status,
                "actual_outcome_summary": usage.actual_outcome_summary,
                "lessons_learned": usage.lessons_learned,
            }
            for usage in usages
        ]
        return Response(
            {
                "record": {
                    "id": record.id,
                    "title": record.title,
                    "category": record.category,
                    "impact_metric": record.impact_metric,
                    "confidence": record.confidence,
                    "avg_efficiency_score": avg_value,
                    "reuse_count": reuse_count,
                    "risk_status": "RISKY" if is_risky else "OK",
                    "warning_message": warning_message,
                },
                "usages": usage_payload,
            },
            status=status.HTTP_200_OK,
        )


class DNAReplicateView(APIView):
    """
    POST /api/events/{pk}/replicate/
    Принимает список ID прошлых решений, адаптирует их под текущий контекст.
    Можно использовать в стадии планирования (is_completed=False).
    """
    permission_classes = [IsAuthenticated, IsTeamMember]
    throttle_classes = [DNAReplicateThrottle]

    def post(self, request, pk):
        team = _require_team(request)
        if not request.user or not request.user.is_authenticated:
            return Response(
                {"error": "Authentication required to replicate decisions."},
                status=status.HTTP_403_FORBIDDEN,
            )
        target_event = get_object_or_404(Event, pk=pk)
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")

        serializer = DNAReplicateRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        dna_ids = serializer.validated_data["dna_record_ids"]

        records_to_replicate = DNARecord.objects.filter(
            id__in=dna_ids,
            source_event__team=team,
        )
        if not records_to_replicate.exists():
            return Response({"error": "No matching DNA records found"}, status=status.HTTP_404_NOT_FOUND)

        usages = services.replicate_dna_to_event(
            target_event,
            records_to_replicate,
            initiated_by=request.user if request.user and request.user.is_authenticated else None,
        )
        log_event(
            team=team,
            actor=request.user,
            action="REPLICATE",
            object_type="Event",
            object_id=target_event.id,
            payload={"dna_record_ids": dna_ids, "count": len(usages)},
        )
        default_days = 14
        if getattr(target_event.team, "settings", None) and target_event.team.settings.default_sla_days:
            default_days = target_event.team.settings.default_sla_days
        due_date = timezone.now().date() + timezone.timedelta(days=default_days)
        DNAUsage.objects.filter(
            id__in=[u.id for u in usages],
            owner__isnull=True,
        ).update(owner=request.user)
        DNAUsage.objects.filter(
            id__in=[u.id for u in usages],
            due_at__isnull=True,
        ).update(due_at=due_date)

        serializer = DNAUsageSerializer(usages, many=True)
        return Response({"usages": serializer.data}, status=status.HTTP_201_CREATED)


class EventDNAUsageListView(APIView):
    permission_classes = [IsAuthenticated, IsTeamMember]

    def get(self, request, pk):
        team = _require_team(request)
        target_event = get_object_or_404(Event, pk=pk)
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")
        usages = (
            DNAUsage.objects.filter(target_event=target_event)
            .select_related("dna_record", "initiated_by", "owner")
            .order_by("-initiated_at", "-id")
        )
        serializer = DNAUsageSerializer(usages, many=True)
        return Response({"usages": serializer.data}, status=status.HTTP_200_OK)


class DNAUsageUpdateView(generics.UpdateAPIView):
    queryset = DNAUsage.objects.all()
    serializer_class = DNAUsageSerializer
    http_method_names = ["patch"]
    permission_classes = [IsAuthenticated, IsTeamMember]

    def get_queryset(self):
        team = _require_team(self.request)
        return DNAUsage.objects.filter(target_event__team=team)

    def partial_update(self, request, *args, **kwargs):
        membership = _require_team_membership(request)
        restricted_fields = {"owner", "due_at", "efficiency_score"}
        if not can_update_usage_sensitive(membership) and restricted_fields & set(request.data.keys()):
            return Response(
                {"error": "Only team owners can update owner, due dates, or efficiency scores."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if "status" in request.data:
            data = dict(request.data)
            data.pop("status", None)
            request._full_data = data
        instance = self.get_object()
        if "owner" in request.data:
            owner_id = request.data.get("owner")
            if owner_id in ("", None):
                data = dict(request.data)
                data["owner"] = None
                request._full_data = data
            else:
                if not TeamMembership.objects.filter(user_id=owner_id, team=instance.target_event.team).exists():
                    return Response(
                        {"error": "Owner must be a member of the same team."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
        if "efficiency_score" in request.data:
            if instance.status == "DRAFT":
                return Response(
                    {"error": "Cannot evaluate a draft decision. Apply it first."},
                    status=status.HTTP_409_CONFLICT,
                )
        if "outcome_status" in request.data and instance.status == "DRAFT":
            return Response(
                {"error": "Cannot review outcome for a draft decision. Apply it first."},
                status=status.HTTP_409_CONFLICT,
            )
        response = super().partial_update(request, *args, **kwargs)
        if "efficiency_score" in request.data:
            instance.refresh_from_db()
            if instance.status != "EVALUATED":
                instance.status = "EVALUATED"
                instance.save(update_fields=["status"])
                response.data["status"] = "EVALUATED"
            log_event(
                team=instance.target_event.team,
                actor=request.user,
                action="EVALUATE",
                object_type="DNAUsage",
                object_id=instance.id,
                payload={
                    "efficiency_score": instance.efficiency_score,
                    "outcome_status": instance.outcome_status,
                    "actual_outcome_summary": instance.actual_outcome_summary,
                },
            )
        return response


class DNADecisionView(APIView):
    """
    POST /api/events/{pk}/decision/
    Creates a draft applied decision (DNAUsage) for a planned context.
    Планирование: is_completed=False. История: is_completed=True (запрещено для решения).
    """
    def post(self, request, pk):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        target_event = get_object_or_404(Event, pk=pk)
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")
        if target_event.is_completed:
            return Response(
                {"error": "Decision context must be planned to request a decision."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        dna_record_id = request.data.get("dna_record_id")
        if not dna_record_id:
            return Response(
                {"error": "dna_record_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        dna_record = get_object_or_404(
            DNARecord,
            pk=dna_record_id,
            source_event__team=team,
        )

        usage, created = DNAUsage.objects.get_or_create(
            target_event=target_event,
            dna_record=dna_record,
            defaults={
                "status": "DRAFT",
                "initiated_by": request.user if request.user and request.user.is_authenticated else None,
            },
        )
        if not created and usage.status in {"APPLIED", "EVALUATED"}:
            return Response(
                {"error": "Decision already applied or evaluated for this context."},
                status=status.HTTP_409_CONFLICT,
            )
        if not created and usage.status == "DRAFT":
            if request.user and request.user.is_authenticated and usage.initiated_by_id is None:
                usage.initiated_by = request.user
                usage.save(update_fields=["initiated_by"])

        serializer = DNAUsageSerializer(usage)
        return Response(serializer.data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class DNADecisionSimulateView(APIView):
    """
    POST /api/events/{pk}/simulate/
    Compares multiple decision bundles and returns the best option.
    Планирование: is_completed=False. История: is_completed=True (запрещено для симуляции).
    """
    permission_classes = [IsAuthenticated, IsTeamMember]
    throttle_classes = [DNASimulateThrottle]

    def post(self, request, pk):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        assert_simulation_limit(team)
        target_event = get_object_or_404(Event, pk=pk)
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")
        if target_event.is_completed:
            return Response(
                {"error": "Decision context must be planned to simulate decisions."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        options = request.data.get("options")
        if not isinstance(options, list) or not options:
            return Response(
                {"error": "Options must be a non-empty list."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        for option in options:
            dna_ids = option.get("dna_record_ids") if isinstance(option, dict) else None
            if not isinstance(dna_ids, list) or not dna_ids:
                return Response(
                    {"error": "Each option must include dna_record_ids list."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        payload = services.simulate_dna_options(
            target_event=target_event,
            options=options,
            team=team,
        )
        log_event(
            team=team,
            actor=request.user,
            action="REPLICATE",
            object_type="Simulation",
            object_id=target_event.id,
            payload={"options_count": len(options)},
        )
        return Response(payload, status=status.HTTP_200_OK)
    permission_classes = [IsAuthenticated, IsTeamMember]


class DecisionPlaybookPreviewView(APIView):
    """
    GET /api/events/{pk}/playbook/preview/?limit=6
    Returns a deterministic launch-readiness playbook for a decision context.
    """
    permission_classes = [IsAuthenticated, IsTeamMember]

    def get(self, request, pk):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        target_event = get_object_or_404(Event, pk=pk)
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")
        try:
            limit = int(request.query_params.get("limit", 6))
        except (TypeError, ValueError):
            limit = 6
        payload = build_launch_readiness_playbook(
            target_event=target_event,
            team=team,
            limit=limit,
        )
        return Response(payload, status=status.HTTP_200_OK)


class DecisionPlaybookApplyView(APIView):
    """
    POST /api/events/{pk}/playbook/apply/
    body: {"dna_record_ids": [1,2,3]}  # optional; defaults to preview top items
    Applies selected playbook decisions as DRAFT usages.
    """
    permission_classes = [IsAuthenticated, IsTeamMember]

    def post(self, request, pk):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        target_event = get_object_or_404(Event, pk=pk)
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")
        if target_event.is_completed:
            return Response(
                {"error": "Decision context must be planned to apply a playbook."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        dna_record_ids = request.data.get("dna_record_ids")
        if dna_record_ids is None:
            preview = build_launch_readiness_playbook(target_event=target_event, team=team, limit=6)
            dna_record_ids = [step["dna_record_id"] for step in preview.get("steps", [])]
        if not isinstance(dna_record_ids, list) or not dna_record_ids:
            return Response(
                {"error": "dna_record_ids must be a non-empty list."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        records = list(
            DNARecord.objects.filter(
                id__in=dna_record_ids,
                source_event__team=team,
            )
        )
        if not records:
            return Response({"error": "No matching DNA records found."}, status=status.HTTP_404_NOT_FOUND)

        result = apply_playbook_to_context(
            target_event=target_event,
            records=records,
            initiated_by=request.user if request.user and request.user.is_authenticated else None,
        )
        log_event(
            team=team,
            actor=request.user,
            action="REPLICATE",
            object_type="Event",
            object_id=target_event.id,
            payload={
                "via": "PLAYBOOK",
                "dna_record_ids": [record.id for record in records],
                "summary": result["summary"],
            },
        )
        serializer = DNAUsageSerializer(result["usages"], many=True)
        return Response(
            {
                "playbook_type": "LAUNCH_READINESS",
                "summary": result["summary"],
                "usages": serializer.data,
            },
            status=status.HTTP_200_OK,
        )
