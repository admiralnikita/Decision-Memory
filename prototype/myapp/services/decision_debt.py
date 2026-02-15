from __future__ import annotations

from typing import Dict, List

from django.utils import timezone

from myapp.models import DNAUsage, Team, TeamMembership, Notification


def calculate_decision_debt(team: Team) -> Dict[str, object]:
    """
    Decision Debt = applied decisions that were not evaluated yet.
    Deterministic, read-only aggregation scoped to a team.
    """
    base_qs = DNAUsage.objects.filter(target_event__team=team)
    total = base_qs.count()
    evaluated = base_qs.filter(status="EVALUATED").count()
    applied = base_qs.filter(status="APPLIED").count()
    debt_count = applied
    debt_ratio = (debt_count / total) if total > 0 else 0

    if total == 0:
        summary = "No applied decisions yet."
    elif debt_ratio >= 0.5:
        summary = "A large share of applied decisions has not been evaluated yet."
    elif debt_ratio >= 0.25:
        summary = "Some applied decisions still need evaluation."
    else:
        summary = "Most applied decisions have been evaluated."

    return {
        "total_decisions": total,
        "evaluated_decisions": evaluated,
        "applied_decisions": applied,
        "debt_count": debt_count,
        "debt_ratio": round(debt_ratio, 2),
        "summary": summary,
    }


def calculate_decision_debt_trend(team: Team, weeks: int = 8) -> List[Dict[str, object]]:
    """
    Trend of decision debt by week (last N weeks).
    """
    today = timezone.now().date()
    start = today - timezone.timedelta(days=7 * weeks)
    items: List[Dict[str, object]] = []
    for i in range(weeks):
        period_start = start + timezone.timedelta(days=i * 7)
        period_end = period_start + timezone.timedelta(days=6)
        qs = DNAUsage.objects.filter(
            target_event__team=team,
            initiated_at__date__gte=period_start,
            initiated_at__date__lte=period_end,
        )
        total = qs.count()
        applied = qs.filter(status="APPLIED").count()
        evaluated = qs.filter(status="EVALUATED").count()
        debt_ratio = (applied / total) if total > 0 else 0
        items.append(
            {
                "period_start": period_start.isoformat(),
                "period_end": period_end.isoformat(),
                "debt_count": applied,
                "debt_ratio": round(debt_ratio, 2),
                "applied_decisions": applied,
                "evaluated_decisions": evaluated,
                "total_decisions": total,
            }
        )
    return items


def ensure_debt_notifications(team: Team) -> None:
    """
    Create a lightweight reminder for decision debt when applied decisions exist.
    Avoid spamming: one active reminder per user at a time.
    """
    debt = calculate_decision_debt(team)
    if debt.get("debt_count", 0) <= 0:
        Notification.objects.filter(
            status="ACTIVE",
            data__type="decision_debt",
            data__team_id=team.id,
        ).update(status="RESOLVED", resolved_at=timezone.now())
        return
    members = TeamMembership.objects.filter(team=team).select_related("user")
    for member in members:
        exists = Notification.objects.filter(
            user=member.user,
            status="ACTIVE",
            data__type="decision_debt",
        ).exists()
        if exists:
            continue
        Notification.objects.create(
            user=member.user,
            kind="INFO",
            title="Decision debt reminder",
            message="Some applied decisions still need evaluation.",
            data={"type": "decision_debt", "team_id": team.id},
        )
