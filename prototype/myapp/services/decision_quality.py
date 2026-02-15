import datetime

from django.db.models import Avg

from myapp.models import DNAUsage
from myapp.services.decision_patterns import detect_decision_patterns


def _grade_evaluation_discipline(evaluated_count, total_count):
    if total_count <= 0:
        return "LOW"
    pct = (evaluated_count / total_count) * 100
    if pct > 70:
        return "GOOD"
    if pct >= 40:
        return "MEDIUM"
    return "LOW"


def _grade_outcome_quality(avg_score):
    if avg_score is None:
        return "LOW"
    if avg_score >= 7:
        return "GOOD"
    if avg_score >= 5:
        return "MEDIUM"
    return "LOW"


def _grade_risk_direction(patterns):
    worsening = sum(1 for pattern in patterns if pattern.get("trend") == "WORSENING")
    improving = sum(1 for pattern in patterns if pattern.get("trend") == "IMPROVING")
    if improving > worsening:
        return "GOOD"
    if improving == worsening:
        return "MEDIUM"
    return "LOW"


def _grade_repetition_penalty(patterns):
    low_occurrences = sum(int(pattern.get("occurrences", 0)) for pattern in patterns)
    if low_occurrences == 0:
        return "GOOD"
    if low_occurrences <= 3:
        return "MEDIUM"
    return "LOW"


def _summarize(level, signals):
    good = [name for name, value in signals.items() if value == "GOOD"]
    low = [name for name, value in signals.items() if value == "LOW"]
    if level == "STRONG":
        return "Consistent evaluation and outcomes are reflected in most signals."
    if level == "NEEDS_ATTENTION":
        return "Multiple signals indicate gaps in evaluation or repeated low-performing decisions."
    if low:
        return "Signals are mixed; focus on areas with low ratings to improve learning."
    if good:
        return "Signals are mixed with several positive indicators."
    return "Signals are mixed across evaluation, outcomes, and risk direction."


def calculate_decision_quality(team, date_from=None, date_to=None):
    """
    Return an explainable Decision Quality Score (DQS) based on evaluation discipline,
    outcomes, risk direction, and repetition of low-performing patterns.
    """
    usage_queryset = DNAUsage.objects.filter(target_event__team=team)
    if date_from or date_to:
        date_filters = {}
        if date_from:
            date_filters["initiated_at__date__gte"] = date_from
        if date_to:
            date_filters["initiated_at__date__lte"] = date_to
        usage_queryset = usage_queryset.filter(**date_filters)
    total_count = usage_queryset.count()
    evaluated_queryset = usage_queryset.filter(status="EVALUATED")
    evaluated_count = evaluated_queryset.count()
    if evaluated_count == 0:
        return {
            "level": "INSUFFICIENT_DATA",
            "summary": "Not enough evaluated decisions to assess decision quality yet.",
        }

    evaluation_discipline = _grade_evaluation_discipline(evaluated_count, total_count)
    avg_score = evaluated_queryset.aggregate(avg=Avg("efficiency_score")).get("avg")
    outcome_quality = _grade_outcome_quality(avg_score)

    patterns = detect_decision_patterns(team=team)
    if date_from or date_to:
        def _in_range(date_str):
            try:
                date_value = datetime.date.fromisoformat(date_str)
            except Exception:
                return False
            if date_from and date_value < date_from:
                return False
            if date_to and date_value > date_to:
                return False
            return True
        patterns = [
            pattern for pattern in patterns
            if any(_in_range(date_str) for date_str in pattern.get("dates", []))
        ]
    risk_direction = _grade_risk_direction(patterns)
    repetition_penalty = _grade_repetition_penalty(patterns)

    signals = {
        "evaluation_discipline": evaluation_discipline,
        "outcome_quality": outcome_quality,
        "risk_direction": risk_direction,
        "repetition_penalty": repetition_penalty,
    }

    good_count = sum(1 for value in signals.values() if value == "GOOD")
    low_count = sum(1 for value in signals.values() if value == "LOW")

    if good_count >= 3:
        level = "STRONG"
    elif low_count >= 3:
        level = "NEEDS_ATTENTION"
    else:
        level = "MODERATE"

    return {
        "level": level,
        "summary": _summarize(level, signals),
        "signals": signals,
    }
