from django.db.models import Avg, Count


def _get_usage_stats(dna_record):
    avg_score = getattr(dna_record, "avg_score", None)
    rated_count = getattr(dna_record, "rated_count", None)
    if avg_score is None or rated_count is None:
        stats = dna_record.usages.aggregate(
            avg_score=Avg("efficiency_score"),
            rated_count=Count("efficiency_score"),
        )
        avg_score = stats.get("avg_score")
        rated_count = stats.get("rated_count") or 0
    return avg_score, rated_count


def assess_dna_record(target_event, dna_record):
    source_event = dna_record.source_event
    target_count = max(target_event.attendees_count, 1)
    scale_ratio = source_event.attendees_count / target_count
    scale_delta = abs(1 - scale_ratio)
    scale_diff_pct = round(scale_delta * 100)
    if scale_delta <= 0.2:
        scale_score = 2
        scale_label = "very close"
    elif scale_delta <= 0.5:
        scale_score = 1
        scale_label = "close"
    else:
        scale_score = 0
        scale_label = "far"

    confidence_scores = {
        "HIGH": 2,
        "MEDIUM": 1,
        "LOW": 0,
    }
    confidence_score = confidence_scores.get(dna_record.confidence, 1)
    avg_score, rated_count = _get_usage_stats(dna_record)

    usage_score = 0
    if rated_count >= 2 and avg_score is not None:
        if avg_score >= 7:
            usage_score = 2
        elif avg_score >= 5:
            usage_score = 1
        elif avg_score >= 4:
            usage_score = 0
        else:
            usage_score = -2
    elif rated_count == 1 and avg_score is not None:
        if avg_score >= 7:
            usage_score = 1
        elif avg_score >= 5:
            usage_score = 0
        else:
            usage_score = -1

    total_score = confidence_score + scale_score + usage_score
    risky_by_rating = rated_count >= 2 and avg_score is not None and avg_score < 4

    if risky_by_rating or total_score <= 1:
        label = "RISKY"
    elif total_score >= 4:
        label = "RECOMMENDED"
    else:
        label = "NEUTRAL"

    format_match = source_event.event_format == target_event.event_format
    evidence = dna_record.evidence_snippet.strip() if dna_record.evidence_snippet else ""
    lines = [
        f"Format match: {'yes' if format_match else 'no'} ({source_event.event_format}).",
        f"Scale difference: {scale_diff_pct}% ({scale_label}).",
        f"Confidence: {dna_record.confidence or 'MEDIUM'}.",
    ]
    if rated_count:
        lines.append(f"Usage ratings: avg {avg_score:.1f} from {rated_count} rating(s).")
    else:
        lines.append("Usage ratings: none yet.")
    if evidence:
        lines.append(f"Evidence: \"{evidence}\"")

    return {
        "label": label,
        "score": total_score,
        "reason": " ".join(lines),
        "avg_score": avg_score,
        "rated_count": rated_count,
    }
