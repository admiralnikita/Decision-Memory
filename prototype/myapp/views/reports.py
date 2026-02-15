import datetime
import io

from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.db.models import Avg, Count, Q
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated

from myapp.models import DecisionQualitySnapshot, DNAUsage, Event, TeamMembership
from myapp.reports_quality import render_decision_quality_report_pdf
from myapp.services.decision_patterns import detect_decision_patterns
from myapp.services.decision_quality import calculate_decision_quality
from myapp.views.common import _resolve_request_team, _require_team_membership
from myapp.policies import can_view_reports
from myapp.permissions import IsTeamMember
from myapp import services
from myapp.services.subscription_plans import assert_plan_feature, assert_simulation_limit
from myapp.services.audit import log_event


def _derive_recommended_focus(dqs_payload):
    signals = dqs_payload.get("signals") or {}
    focus = []
    if signals.get("evaluation_discipline") == "LOW":
        focus.append("Increase evaluation of applied decisions to build team learning.")
    if signals.get("outcome_quality") == "LOW":
        focus.append("Review low-outcome decisions to identify what to change.")
    if signals.get("risk_direction") == "LOW":
        focus.append("Address worsening risk patterns before repeating them.")
    if signals.get("repetition_penalty") == "LOW":
        focus.append("Reduce reuse of low-performing decision patterns.")
    return focus[:2]


class TeamDecisionQualityReportView(APIView):
    """
    GET /api/teams/{team_id}/reports/decision-quality.pdf?days=30|60|90&edition=standard|investor
    Returns a PDF report summarizing decision quality for a time window.
    """
    def get(self, request, team_id):
        user = request.user
        if not user or not user.is_authenticated:
            raise PermissionDenied("Authentication required.")
        membership = TeamMembership.objects.filter(user=user, team_id=team_id).select_related("team").first()
        if not membership:
            raise PermissionDenied("User is not a member of this team.")
        if not can_view_reports(membership):
            raise PermissionDenied("Only team owners can view reports.")
        assert_plan_feature(
            membership.team,
            "pdf_reports",
            "PDF reports are available on Pro and Premium plans.",
        )

        days_param = request.query_params.get("days", "60")
        try:
            days = int(days_param)
        except (TypeError, ValueError):
            return Response({"error": "Invalid days parameter."}, status=status.HTTP_400_BAD_REQUEST)
        if days not in {30, 60, 90}:
            return Response({"error": "days must be one of 30, 60, 90."}, status=status.HTTP_400_BAD_REQUEST)
        edition = str(request.query_params.get("edition") or "standard").lower()
        if edition not in {"standard", "investor"}:
            return Response(
                {"error": "edition must be one of standard, investor."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        period_end = datetime.date.today()
        period_start = period_end - datetime.timedelta(days=days)
        dqs_payload = calculate_decision_quality(
            membership.team,
            date_from=period_start,
            date_to=period_end,
        )

        snapshot_qs = (
            DecisionQualitySnapshot.objects.filter(
                team=membership.team,
                period_start__gte=period_start,
                period_end__lte=period_end,
            )
            .order_by("-period_start")[:8]
        )
        trend_items = [
            {
                "period_start": snapshot.period_start.isoformat(),
                "period_end": snapshot.period_end.isoformat(),
                "level": snapshot.level,
            }
            for snapshot in reversed(list(snapshot_qs))
        ]

        patterns = detect_decision_patterns(team=membership.team)
        filtered_patterns = []
        for pattern in patterns:
            dates = []
            for date_value in pattern.get("dates", []):
                try:
                    dates.append(datetime.date.fromisoformat(date_value))
                except ValueError:
                    continue
            if any(period_start <= date <= period_end for date in dates):
                filtered_patterns.append(pattern)

        risk_priority = {"HIGH": 0, "MEDIUM": 1}
        filtered_patterns.sort(
            key=lambda item: (
                risk_priority.get(item.get("risk_level"), 2),
                -item.get("occurrences", 0),
                item.get("avg_score", 0),
            )
        )
        top_risks = filtered_patterns[:3]

        usages_qs = DNAUsage.objects.filter(
            target_event__team=membership.team,
            target_event__date__gte=period_start,
            target_event__date__lte=period_end,
        )
        evaluated_qs = usages_qs.filter(status="EVALUATED")
        metrics = {
            "contexts_count": Event.objects.filter(
                team=membership.team,
                date__gte=period_start,
                date__lte=period_end,
            ).count(),
            "usages_total": usages_qs.count(),
            "usages_draft": usages_qs.filter(status="DRAFT").count(),
            "usages_applied": usages_qs.filter(status="APPLIED").count(),
            "usages_evaluated": evaluated_qs.count(),
            "avg_efficiency_score": evaluated_qs.aggregate(value=Avg("efficiency_score")).get("value"),
            "overdue_sla": usages_qs.filter(
                due_at__isnull=False,
                due_at__lt=timezone.now(),
            ).exclude(status="EVALUATED").count(),
            "due_soon_sla": usages_qs.filter(
                due_at__isnull=False,
                due_at__gte=timezone.now().date(),
                due_at__lte=(timezone.now().date() + datetime.timedelta(days=7)),
            ).exclude(status="EVALUATED").count(),
            "high_risk_patterns": len([item for item in filtered_patterns if item.get("risk_level") == "HIGH"]),
            "worsening_patterns": len([item for item in filtered_patterns if item.get("trend") == "WORSENING"]),
        }
        total_usages = metrics["usages_total"] or 0
        metrics["lifecycle_mix"] = {
            "DRAFT": {
                "count": metrics["usages_draft"],
                "share": round((metrics["usages_draft"] / total_usages) * 100, 1) if total_usages else 0.0,
            },
            "APPLIED": {
                "count": metrics["usages_applied"],
                "share": round((metrics["usages_applied"] / total_usages) * 100, 1) if total_usages else 0.0,
            },
            "EVALUATED": {
                "count": metrics["usages_evaluated"],
                "share": round((metrics["usages_evaluated"] / total_usages) * 100, 1) if total_usages else 0.0,
            },
        }

        top_contexts = (
            Event.objects.filter(
                team=membership.team,
                date__gte=period_start,
                date__lte=period_end,
            )
            .annotate(
                decisions_count=Count("dna_usages"),
                avg_score=Avg("dna_usages__efficiency_score"),
                evaluated_count=Count("dna_usages", filter=Q(dna_usages__status="EVALUATED")),
            )
            .order_by("-decisions_count", "title")[:6]
        )
        owner_workload = (
            usages_qs.filter(owner__isnull=False)
            .values("owner__email")
            .annotate(
                total=Count("id"),
                overdue=Count("id", filter=Q(due_at__lt=timezone.now().date()) & ~Q(status="EVALUATED")),
                evaluated=Count("id", filter=Q(status="EVALUATED")),
            )
            .order_by("-total", "owner__email")[:8]
        )
        appendix = {
            "top_contexts": [
                {
                    "title": item.title,
                    "date": item.date.isoformat() if item.date else "-",
                    "decisions_count": item.decisions_count,
                    "evaluated_count": item.evaluated_count,
                    "avg_score": item.avg_score,
                }
                for item in top_contexts
            ],
            "owner_workload": [
                {
                    "owner_email": item.get("owner__email") or "Unassigned",
                    "total": item.get("total", 0),
                    "evaluated": item.get("evaluated", 0),
                    "overdue": item.get("overdue", 0),
                }
                for item in owner_workload
            ],
            "risk_register": filtered_patterns[:10],
        }

        recommended_focus = _derive_recommended_focus(dqs_payload)
        period_label = f"Last {days} days ({period_start.isoformat()} to {period_end.isoformat()})"
        pdf_bytes = render_decision_quality_report_pdf(
            team_name=membership.team.name,
            period_label=period_label,
            dqs_payload=dqs_payload,
            trend_items=trend_items,
            top_risks=top_risks,
            recommended_focus=recommended_focus,
            metrics=metrics,
            appendix=appendix,
            edition=edition,
        )
        filename = f"decision_quality_report_{membership.team.id}_{period_end.strftime('%Y%m%d')}.pdf"
        response = FileResponse(io.BytesIO(pdf_bytes), content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response


class DNADecisionReportView(APIView):
    """
    POST /api/events/{pk}/report/decision.pdf
    Returns a PDF decision report for simulated groups.
    Планирование: is_completed=False. История: is_completed=True (запрещено для отчета).
    """
    def post(self, request, pk):
        team = _resolve_request_team(request)
        if not team:
            raise PermissionDenied("Team header required.")
        assert_plan_feature(
            team,
            "pdf_reports",
            "PDF reports are available on Pro and Premium plans.",
        )
        assert_simulation_limit(team)
        membership = _require_team_membership(request)
        if not can_view_reports(membership):
            raise PermissionDenied("Only team owners can view reports.")
        target_event = get_object_or_404(Event, pk=pk)
        if target_event.team_id != team.id:
            raise PermissionDenied("Event does not belong to active team.")
        if target_event.is_completed:
            return Response(
                {"error": "Decision context must be planned to generate a decision report."},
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
            payload={"options_count": len(options), "via": "REPORT"},
        )
        from myapp.reports import render_decision_report_pdf
        pdf_bytes = render_decision_report_pdf(
            target_event=target_event,
            simulate_payload=payload,
        )
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = "inline; filename=decision-report.pdf"
        return response
    permission_classes = [IsAuthenticated, IsTeamMember]
