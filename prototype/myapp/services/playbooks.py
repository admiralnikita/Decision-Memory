from __future__ import annotations

from typing import Iterable

from django.db.models import Avg, Count, F, Q

from myapp.models import DNARecord, DNAUsage
from myapp.services import build_risk_warning
from myapp.services.decision_patterns import detect_decision_patterns


def _relevant_records_for_context(*, target_event, team, limit: int = 8) -> list[DNARecord]:
    min_pax = max(1, int((target_event.attendees_count or 0) * 0.5))
    max_pax = max(min_pax, int((target_event.attendees_count or 0) * 1.5))

    queryset = (
        DNARecord.objects.filter(
            source_event__team=team,
            source_event__event_format=target_event.event_format,
            source_event__attendees_count__range=(min_pax, max_pax),
        )
        .annotate(
            avg_score=Avg("usages__efficiency_score"),
            rated_count=Count("usages__efficiency_score"),
        )
        .order_by(
            F("avg_score").desc(nulls_last=True),
            F("rated_count").desc(),
            "id",
        )
    )
    return list(queryset[: max(1, min(20, int(limit)))])


def build_launch_readiness_playbook(*, target_event, team, limit: int = 6) -> dict:
    """
    Build a deterministic launch-readiness playbook from historical decisions.
    No writes are performed.
    """
    records = _relevant_records_for_context(target_event=target_event, team=team, limit=limit)
    patterns = detect_decision_patterns(team=team)
    high_worsening = [
        pattern
        for pattern in patterns
        if pattern.get("risk_level") == "HIGH" and pattern.get("trend") == "WORSENING"
    ][:3]

    prioritized = []
    for record in records:
        avg_score = getattr(record, "avg_score", None)
        rated_count = int(getattr(record, "rated_count", 0) or 0)
        is_risky, warning_message = build_risk_warning(avg_score)
        priority = 1 if is_risky else 0
        prioritized.append(
            {
                "record": record,
                "priority": priority,
                "avg_score": avg_score,
                "rated_count": rated_count,
                "warning_message": warning_message,
            }
        )
    prioritized.sort(
        key=lambda item: (
            item["priority"],
            -(item["avg_score"] or 0),
            -item["rated_count"],
            item["record"].id,
        )
    )

    steps = []
    for idx, item in enumerate(prioritized[: max(1, min(10, int(limit)))], start=1):
        record = item["record"]
        steps.append(
            {
                "step": idx,
                "title": record.title,
                "action": record.core_instruction,
                "category": record.category,
                "dna_record_id": record.id,
                "based_on": {
                    "impact_metric": record.impact_metric,
                    "avg_score": item["avg_score"],
                    "rated_count": item["rated_count"],
                },
                "risk_status": "RISKY" if item["priority"] == 1 else "OK",
                "warning_message": item["warning_message"],
            }
        )

    return {
        "playbook_type": "LAUNCH_READINESS",
        "title": f"Launch readiness for {target_event.title}",
        "summary": "Checklist derived from evaluated team decisions for a similar context.",
        "steps": steps,
        "risk_watchlist": [
            {
                "pattern": item.get("pattern"),
                "category": item.get("category"),
                "trend": item.get("trend"),
            }
            for item in high_worsening
        ],
    }


def apply_playbook_to_context(*, target_event, records: Iterable[DNARecord], initiated_by=None):
    """
    Apply selected playbook records to a context as DRAFT decision usages.
    Does not overwrite APPLIED/EVALUATED entries.
    """
    usages = []
    created_count = 0
    reused_count = 0
    blocked_count = 0

    for record in records:
        usage, created = DNAUsage.objects.get_or_create(
            target_event=target_event,
            dna_record=record,
            defaults={
                "status": "DRAFT",
                "initiated_by": initiated_by if initiated_by and initiated_by.is_authenticated else None,
            },
        )
        if created:
            created_count += 1
            usages.append(usage)
            continue
        if usage.status in {"APPLIED", "EVALUATED"}:
            blocked_count += 1
            usages.append(usage)
            continue
        if usage.status == "DRAFT":
            reused_count += 1
            if initiated_by and initiated_by.is_authenticated and usage.initiated_by_id is None:
                usage.initiated_by = initiated_by
                usage.save(update_fields=["initiated_by"])
            usages.append(usage)

    return {
        "usages": usages,
        "summary": {
            "created": created_count,
            "reused_draft": reused_count,
            "blocked_existing": blocked_count,
            "total": len(usages),
        },
    }
