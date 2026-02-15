import datetime
import re

from django.db.models import Avg, Count

from myapp.models import DNARecord, DNAUsage


TREND_WINDOW_DAYS = 90
DRIFT_WINDOW_DAYS = 90
DRIFT_THRESHOLD = 0.5

STOP_WORDS = {
    "without",
    "no",
    "missing",
    "lack",
    "the",
    "a",
    "an",
    "of",
    "and",
    "or",
    "to",
    "for",
    "in",
    "on",
    "with",
}


def _normalize_title(title: str) -> list[str]:
    cleaned = re.sub(r"[^\w\s]", " ", (title or "").lower())
    tokens = [token for token in cleaned.split() if token and token not in STOP_WORDS]
    return tokens


def _group_key(tokens: list[str]) -> str:
    if not tokens:
        return "generic"
    return " ".join(tokens[:3])

def _extract_pattern_dates(records):
    dates = []
    for record in records:
        date = getattr(record.source_event, "date", None)
        if date:
            dates.append(date.isoformat())
    return sorted(set(dates))

def _compute_trend(dates):
    """
    Derive a descriptive trend label from historical dates.
    This is not predictive: it summarizes past direction only.
    No ML or forecasting is used here.
    """
    if len(dates) < 3:
        # Not enough history to form a stable trend view.
        return "INSUFFICIENT_DATA", 0, 0
    # Compare recent occurrences within a fixed window vs. earlier history.
    cutoff = datetime.date.today() - datetime.timedelta(days=TREND_WINDOW_DAYS)
    recent = 0
    previous = 0
    for date in dates:
        if date >= cutoff:
            recent += 1
        else:
            previous += 1
    if recent > previous:
        # More recent occurrences suggests a worsening historical pattern.
        return "WORSENING", recent, previous
    if recent < previous:
        # Fewer recent occurrences suggests an improving historical pattern.
        return "IMPROVING", recent, previous
    # Equal counts indicate stability in historical incidence, not future certainty.
    return "STABLE", recent, previous

def _compute_drift(usage_items):
    """
    Compare recent vs previous effectiveness to detect drift.
    This is descriptive only and uses historical averages.
    """
    if not usage_items:
        return "INSUFFICIENT_DATA", None, None, None
    cutoff = datetime.date.today() - datetime.timedelta(days=DRIFT_WINDOW_DAYS)
    recent_scores = []
    previous_scores = []
    for date, score in usage_items:
        if not date or score is None:
            continue
        if date >= cutoff:
            recent_scores.append(score)
        else:
            previous_scores.append(score)
    if not recent_scores or not previous_scores:
        return "INSUFFICIENT_DATA", None, None, None
    recent_avg = sum(recent_scores) / len(recent_scores)
    previous_avg = sum(previous_scores) / len(previous_scores)
    delta = round(recent_avg - previous_avg, 2)
    if recent_avg <= previous_avg - DRIFT_THRESHOLD:
        return "DRIFTING", round(recent_avg, 2), round(previous_avg, 2), delta
    return "STABLE", round(recent_avg, 2), round(previous_avg, 2), delta

def detect_decision_patterns(team=None):
    """
    Detect repeated risky decision patterns from historical DNAUsage data.
    Returns a list of pattern objects.
    """
    usage_queryset = DNAUsage.objects.filter(efficiency_score__isnull=False)
    if team is not None:
        usage_queryset = usage_queryset.filter(dna_record__source_event__team=team)
    usage_stats = (
        usage_queryset
        .values("dna_record_id")
        .annotate(avg_score=Avg("efficiency_score"), occurrences=Count("id"))
    )
    stats_map = {
        stat["dna_record_id"]: stat
        for stat in usage_stats
        if stat["avg_score"] is not None
    }

    record_ids = list(stats_map.keys())
    records_queryset = DNARecord.objects.filter(id__in=record_ids)
    if team is not None:
        records_queryset = records_queryset.filter(source_event__team=team)
    records = records_queryset

    grouped = {}
    record_map = {record.id: record for record in records}
    usage_details = (
        usage_queryset
        .filter(dna_record_id__in=record_ids)
        .values("dna_record_id", "efficiency_score", "target_event__date")
    )
    usage_by_record = {}
    for row in usage_details:
        rid = row["dna_record_id"]
        usage_by_record.setdefault(rid, []).append(
            (row.get("target_event__date"), row.get("efficiency_score"))
        )
    for record in records:
        stat = stats_map.get(record.id)
        if not stat:
            continue
        avg_score = float(stat["avg_score"])
        if avg_score >= 4:
            continue
        tokens = _normalize_title(record.title)
        key = _group_key(tokens)
        entry = grouped.setdefault(
            key,
            {
                "category": record.category,
                "tokens": tokens,
                "scores": [],
                "occurrences": 0,
                "records": set(),
            },
        )
        entry["scores"].append(avg_score)
        entry["records"].add(record.id)
        entry["occurrences"] = len(entry["records"])

    patterns = []
    for key, entry in grouped.items():
        occurrences = entry["occurrences"]
        if occurrences < 2:
            continue
        related_records = [record_map[rid] for rid in entry["records"] if rid in record_map]
        drift_items = []
        for rid in entry["records"]:
            drift_items.extend(usage_by_record.get(rid, []))
        drift_status, drift_recent_avg, drift_previous_avg, drift_delta = _compute_drift(drift_items)
        dates = _extract_pattern_dates(related_records)
        trend, recent_occurrences, previous_occurrences = _compute_trend(
            [datetime.date.fromisoformat(d) for d in dates]
        )
        avg_score = sum(entry["scores"]) / len(entry["scores"]) if entry["scores"] else 0.0
        risk_level = "HIGH" if occurrences >= 3 and avg_score < 4 else "MEDIUM"
        tokens = entry["tokens"] or key.split()
        pattern = " ".join(tokens[:4]).strip() or "Repeated low-performing decision"
        patterns.append(
            {
                "pattern": pattern,
                "category": entry["category"],
                "occurrences": occurrences,
                "avg_score": round(avg_score, 2),
                "risk_level": risk_level,
                "dates": dates,
                "trend": trend,
                "recent_occurrences": recent_occurrences,
                "previous_occurrences": previous_occurrences,
                "trend_window_days": TREND_WINDOW_DAYS,
                "drift_status": drift_status,
                "drift_recent_avg": drift_recent_avg,
                "drift_previous_avg": drift_previous_avg,
                "drift_delta": drift_delta,
                "drift_window_days": DRIFT_WINDOW_DAYS,
            }
        )

    return patterns
