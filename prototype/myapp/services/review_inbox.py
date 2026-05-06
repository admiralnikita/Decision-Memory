from __future__ import annotations

from dataclasses import dataclass

from django.db.models import Avg, Count, Q
from django.utils import timezone

from myapp.models import DNAUsage
from myapp.services import build_risk_warning


@dataclass(frozen=True)
class InboxPriority:
    code: str
    urgency: str
    order: int
    recommended_action: str


PRIORITIES = {
    "OVERDUE": InboxPriority("OVERDUE", "HIGH", 0, "Evaluate immediately"),
    "DUE_SOON": InboxPriority("DUE_SOON", "HIGH", 1, "Review due date and complete evaluation"),
    "APPLIED_NO_SCORE": InboxPriority("APPLIED_NO_SCORE", "MEDIUM", 2, "Add outcome score"),
    "RISKY_REUSE": InboxPriority("RISKY_REUSE", "MEDIUM", 3, "Validate mitigation before reuse"),
    "UNASSIGNED": InboxPriority("UNASSIGNED", "MEDIUM", 4, "Assign an owner"),
    "DRAFT": InboxPriority("DRAFT", "LOW", 5, "Decide whether to apply or archive"),
}


def build_review_inbox(team) -> dict:
    today = timezone.now().date()
    usages = (
        DNAUsage.objects.filter(target_event__team=team)
        .exclude(status="EVALUATED")
        .select_related("target_event", "dna_record", "owner")
        .annotate(
            dna_avg_score=Avg(
                "dna_record__usages__efficiency_score",
                filter=Q(dna_record__usages__target_event__team=team),
            ),
            dna_rated_count=Count(
                "dna_record__usages__efficiency_score",
                filter=Q(dna_record__usages__target_event__team=team),
            ),
        )
    )

    items = []
    summary = {
        "total": 0,
        "high": 0,
        "medium": 0,
        "low": 0,
        "overdue": 0,
        "unassigned": 0,
        "risky": 0,
    }

    for usage in usages:
        reasons: list[str] = []
        priority = None
        due_at = usage.due_at
        outcome_review_date = usage.outcome_review_date
        avg_score = getattr(usage, "dna_avg_score", None)
        rated_count = int(getattr(usage, "dna_rated_count", 0) or 0)
        is_risky, warning_message = build_risk_warning(avg_score)

        effective_review_date = outcome_review_date or due_at

        if effective_review_date and effective_review_date < today:
            priority = PRIORITIES["OVERDUE"]
            summary["overdue"] += 1
            reasons.append(f"Overdue by {(today - effective_review_date).days} day(s)")
            if outcome_review_date:
                reasons.append("Outcome review date has passed")
        elif effective_review_date and effective_review_date <= today + timezone.timedelta(days=1):
            priority = PRIORITIES["DUE_SOON"]
            reasons.append("Due within 24 hours")
        elif usage.status == "APPLIED" and usage.efficiency_score is None:
            priority = PRIORITIES["APPLIED_NO_SCORE"]
            reasons.append("Applied decision has no outcome score yet")
        elif is_risky and usage.status in {"DRAFT", "APPLIED"}:
            priority = PRIORITIES["RISKY_REUSE"]
            summary["risky"] += 1
            reasons.append(warning_message or "Historically risky decision")
        elif usage.owner_id is None:
            priority = PRIORITIES["UNASSIGNED"]
            summary["unassigned"] += 1
            reasons.append("No owner assigned")
        elif usage.status == "DRAFT":
            priority = PRIORITIES["DRAFT"]
            reasons.append("Still in draft state")

        if not priority:
            continue

        owner_name = None
        if usage.owner:
            owner_name = (
                usage.owner.get_full_name()
                or usage.owner.get_username()
                or getattr(usage.owner, "email", None)
            )

        summary["total"] += 1
        summary[priority.urgency.lower()] += 1
        items.append(
            {
                "usage_id": usage.id,
                "record_id": usage.dna_record_id,
                "decision_title": usage.dna_record.title,
                "category": usage.dna_record.category,
                "context_id": usage.target_event_id,
                "context_title": usage.target_event.title,
                "status": usage.status,
                "owner_id": usage.owner_id,
                "owner_name": owner_name,
                "due_at": due_at.isoformat() if due_at else None,
                "outcome_review_date": outcome_review_date.isoformat() if outcome_review_date else None,
                "avg_score": avg_score,
                "rated_count": rated_count,
                "priority_code": priority.code,
                "urgency": priority.urgency,
                "recommended_action": priority.recommended_action,
                "reasons": reasons,
                "warning_message": warning_message if is_risky else None,
                "expected_outcome_metric": usage.expected_outcome_metric,
                "expected_outcome_target": usage.expected_outcome_target,
            }
        )

    items.sort(
        key=lambda item: (
            PRIORITIES[item["priority_code"]].order,
            item["outcome_review_date"] or item["due_at"] or "9999-12-31",
            item["decision_title"].lower(),
            item["usage_id"],
        )
    )
    return {"summary": summary, "items": items}
