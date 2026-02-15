from myapp.models import DecisionQualitySnapshot
from myapp.services.decision_quality import calculate_decision_quality


def compute_weekly_snapshot(team, period_start, period_end):
    """
    Compute and persist a weekly Decision Quality Score snapshot for a team.
    Idempotent: updates or creates the snapshot for the same period.
    """
    payload = calculate_decision_quality(
        team,
        date_from=period_start,
        date_to=period_end,
    )
    snapshot, _created = DecisionQualitySnapshot.objects.update_or_create(
        team=team,
        period_start=period_start,
        period_end=period_end,
        defaults={
            "level": payload.get("level", "INSUFFICIENT_DATA"),
            "summary": payload.get(
                "summary",
                "Not enough evaluated decisions to assess decision quality yet.",
            ),
            "signals": payload.get("signals", {}),
        },
    )
    return snapshot
