def explain_dna_recommendation(
    *,
    target_event,
    dna_record,
    avg_score: float | None,
    rated_count: int,
) -> dict:
    """
    Explain DNA recommendation status with deterministic, rule-based scoring.
    """
    reasons = []
    risk_flags = []
    score = 0.5

    def add_reason(code, message):
        reasons.append({"code": code, "message": message})

    def add_risk(code, message):
        risk_flags.append({"code": code, "message": message})

    source_event = dna_record.source_event

    if source_event.event_format == target_event.event_format:
        add_reason("FORMAT_MATCH", "Event format matches the target event.")
        score += 0.15
    else:
        add_risk("FORMAT_MISMATCH", "Event format differs from the target event.")
        score -= 0.25

    source_attendees = getattr(source_event, "attendees_count", 0) or 0
    target_attendees = getattr(target_event, "attendees_count", 0) or 0
    if source_attendees <= 0:
        ratio = 0.0
    else:
        ratio = target_attendees / source_attendees

    if 0.7 <= ratio <= 1.3:
        add_reason("SCALE_SIMILAR", "Event scale is similar to the target.")
        score += 0.15
    elif 0.4 <= ratio <= 1.6:
        add_reason("SCALE_DIFFERENT", "Event scale is somewhat different.")
    else:
        add_risk("SCALE_MISMATCH", "Event scale is very different.")
        score -= 0.10

    repeated_failure = False
    if rated_count >= 2 and avg_score is not None:
        if avg_score >= 7:
            add_reason("PROVEN_EFFECTIVE", "Historically effective in prior usage.")
            score += 0.20
        elif avg_score < 4:
            add_risk("REPEATED_FAILURE", "Repeated low effectiveness ratings.")
            score -= 0.25
            repeated_failure = True
        else:
            add_reason("MIXED_RESULTS", "Mixed results in prior usage.")
    else:
        add_reason("NOT_YET_RATED", "No historical ratings yet.")

    confidence = getattr(dna_record, "confidence", None)
    if confidence == "HIGH":
        add_reason("HIGH_CONFIDENCE", "High confidence in this insight.")
        score += 0.05
    elif confidence == "MEDIUM":
        add_reason("MEDIUM_CONFIDENCE", "Medium confidence in this insight.")
    elif confidence == "LOW":
        add_risk("LOW_CONFIDENCE", "Low confidence in this insight.")
        score -= 0.05

    score = max(0.0, min(1.0, score))

    has_format_mismatch = any(flag["code"] == "FORMAT_MISMATCH" for flag in risk_flags)
    status = "NEUTRAL"
    if any(flag["code"] == "REPEATED_FAILURE" for flag in risk_flags) or has_format_mismatch:
        status = "RISKY"
    elif score >= 0.7 and not repeated_failure and not has_format_mismatch:
        status = "RECOMMENDED"

    return {
        "recommended": status != "RISKY",
        "status": status,
        "score": score,
        "reasons": reasons,
        "risk_flags": risk_flags,
    }
