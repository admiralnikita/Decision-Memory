import hashlib
import logging
import re

from django.conf import settings
from django.db import transaction
from django.db.models import Avg, Count, F, Q

from . import gemini, prompts
from myapp import reasoning as dna_reasoning

RISKY_AVG_THRESHOLD = 4.0


def avg_efficiency_score(dna_record):
    stats = DNAUsage.objects.filter(
        dna_record=dna_record,
        efficiency_score__isnull=False,
    ).aggregate(avg_score=Avg("efficiency_score"))
    return stats.get("avg_score")


def build_risk_warning(avg_score, threshold=RISKY_AVG_THRESHOLD):
    if avg_score is None:
        return False, None
    if avg_score < threshold:
        return True, (
            f"Warning: This past decision averaged {avg_score:.1f}/10 in prior outcomes "
            "and may be risky to reuse."
        )
    return False, None
from ..models import DNARecord, DNAUsage

logger = logging.getLogger(__name__)


def _normalize_text(text):
    return " ".join(text.lower().split())

def _short_text_hash(text):
    digest = hashlib.sha256((text or "").encode("utf-8")).hexdigest()
    return digest[:10]

def _classify_gemini_error(exc):
    message = str(exc).lower()
    if not getattr(settings, "GEMINI_API_KEY", ""):
        return "NO_API_KEY"
    if "timeout" in message or "timed out" in message or "nodename nor servname" in message:
        return "NETWORK_OR_TIMEOUT"
    if "json" in message or "parse" in message:
        return "JSON_PARSE_ERROR"
    return "NETWORK_OR_TIMEOUT"

def _normalize_sentence_for_dedupe(text):
    lowered = (text or "").lower()
    lowered = re.sub(r"[^\w\s]", " ", lowered)
    return " ".join(lowered.split())

def _fallback_title(sentence):
    words = re.sub(r"[^\w\s]", " ", sentence).split()
    if not words:
        return "[FALLBACK] Insight"
    short = " ".join(words[:6])
    return f"[FALLBACK] {short}".strip()

def _fallback_confidence(sentence):
    text = sentence.lower()
    has_number = bool(re.search(r"\d", text))
    has_percent = "%" in text or bool(re.search(r"\b\d{1,3}%\b", text))
    has_time = bool(re.search(r"\b\d+(\.\d+)?\s*(min|mins|minute|minutes|hour|hours)\b", text))
    has_currency = "$" in text or bool(re.search(r"\b(usd|eur|kzt)\b", text))
    has_currency_amount = bool(re.search(r"\b\d+\s*(usd|eur|kzt)\b", text))
    has_savings = "savings" in text

    if has_number and (has_percent or has_time or has_currency or has_currency_amount or has_savings):
        return "MEDIUM"
    return "LOW"

def _fallback_evidence(sentence):
    cleaned = " ".join((sentence or "").split())
    return cleaned[:200]

def _fallback_capture_records(raw_text):
    sentences = [
        s.strip()
        for s in re.split(r"[\\n\\.\\!\\?]+", raw_text or "")
        if s.strip()
    ]
    keyword_map = {
        "RISKS": [
            "risk",
            "fraud",
            "kyc",
            "compliance",
            "security",
            "incident",
            "breach",
            "error",
            "issue",
        ],
        "MARKETING": [
            "marketing",
            "campaign",
            "acquisition",
            "retention",
            "churn",
            "activation",
            "conversion",
            "growth",
        ],
        "CONTENT": [
            "faq",
            "documentation",
            "guide",
            "tutorial",
            "content",
            "help center",
            "examples",
        ],
        "TECH": [
            "latency",
            "performance",
            "downtime",
            "api",
            "integration",
            "bug",
            "crash",
            "error rate",
        ],
        "BUDGET": [
            "cost",
            "budget",
            "pricing",
            "revenue",
            "roi",
            "margin",
            "discount",
        ],
        "LOGISTICS": [
            "queue",
            "process",
            "workflow",
            "approval",
            "review",
            "handoff",
            "escalation",
        ],
    }
    records = []
    seen = set()
    for idx, sentence in enumerate(sentences[:4], start=1):
        normalized = _normalize_sentence_for_dedupe(sentence)
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        lowered = sentence.lower()
        category = "LOGISTICS"
        for key, keywords in keyword_map.items():
            if any(word in lowered for word in keywords):
                category = key
                break
        evidence = _fallback_evidence(sentence)
        title = _fallback_title(sentence)
        core = f"Use this insight: {sentence[:100]}"
        impact = "Reported improvement"
        if "%" in sentence:
            impact = sentence[:80]
        records.append(
            {
                "category": category,
                "title": title,
                "core_instruction": core,
                "impact_metric": impact,
                "confidence": _fallback_confidence(sentence),
                "evidence_snippet": evidence,
            }
        )
    return records


def _is_junk_record(title, core_instruction, impact_metric, evidence_snippet):
    if len(title.strip()) < 4:
        return True
    if len(core_instruction.strip()) < 10:
        return True
    if len(impact_metric.strip()) < 5:
        return True
    if not evidence_snippet.strip():
        return True
    if len(evidence_snippet.strip()) > 255:
        return True
    return False


def capture_dna_from_text(source_event, raw_text):
    """
    Extracts DNA records from raw text and stores them in the database.
    Returns a list of created DNARecord objects.
    """
    prompt = prompts.get_capture_prompt(source_event, raw_text)
    text_hash = _short_text_hash(raw_text)
    try:
        records_data = gemini.generate_content(prompt, as_json=True)
    except Exception as exc:
        reason = _classify_gemini_error(exc)
        logger.warning(
            "Gemini capture failed, using fallback. reason=%s event_id=%s text_hash=%s",
            reason,
            source_event.id,
            text_hash,
        )
        records_data = _fallback_capture_records(raw_text)

    if not records_data:
        logger.warning(
            "Gemini capture returned empty payload, using fallback. reason=%s event_id=%s text_hash=%s",
            "BLOCKED_OR_EMPTY",
            source_event.id,
            text_hash,
        )
        records_data = _fallback_capture_records(raw_text)
    if not records_data:
        logger.info("Fallback capture returned empty payload.")
        return [], 0
    if not isinstance(records_data, list):
        logger.warning(
            "Gemini capture returned non-list payload, using fallback. reason=%s event_id=%s text_hash=%s",
            "JSON_PARSE_ERROR",
            source_event.id,
            text_hash,
        )
        records_data = _fallback_capture_records(raw_text)
    if not records_data:
        logger.info("Fallback capture returned empty payload.")
        return [], 0
    logger.info("Gemini capture raw payload: %r", records_data)

    created = []
    skipped_count = 0
    seen_keys = set()
    seen_titles = set()
    raw_text_norm = _normalize_text(raw_text)
    evidence_max_len = DNARecord._meta.get_field("evidence_snippet").max_length or 200
    valid_confidence = dict(DNARecord.CONFIDENCE_CHOICES)
    existing_titles = {
        (title or "").lower().strip()
        for title in DNARecord.objects.filter(source_event=source_event).values_list("title", flat=True)
        if title
    }
    existing_keys = {
        (
            category,
            _normalize_text(title),
            _normalize_text(core_instruction),
            _normalize_text(impact_metric),
        )
        for category, title, core_instruction, impact_metric in DNARecord.objects.filter(
            source_event=source_event
        ).values_list("category", "title", "core_instruction", "impact_metric")
    }
    records_to_create = []
    with transaction.atomic():
        for item in records_data:
            if not isinstance(item, dict):
                skipped_count += 1
                continue
            category = item.get("category")
            title = item.get("title")
            core_instruction = item.get("core_instruction")
            impact_metric = item.get("impact_metric")
            confidence = item.get("confidence")
            evidence_snippet = item.get("evidence_snippet")
            if not all([category, title, core_instruction, impact_metric, evidence_snippet]):
                skipped_count += 1
                continue
            if confidence not in valid_confidence:
                confidence = "MEDIUM"
            if len(evidence_snippet) > 140:
                evidence_snippet = evidence_snippet[:140]
            evidence_snippet = evidence_snippet[:evidence_max_len]
            normalized_title = title.lower().strip()
            core_trimmed = core_instruction.strip()
            if len(title) < 6 or len(core_trimmed) < 25:
                skipped_count += 1
                continue
            action_verbs = [
                "Use", "Add", "Create", "Prepare", "Check", "Plan",
                "Set", "Send", "Provide", "Avoid", "Implement",
            ]
            starts_with_action = any(
                core_trimmed.startswith(verb) and (
                    len(core_trimmed) == len(verb) or core_trimmed[len(verb)].isspace()
                )
                for verb in action_verbs
            )
            first_word = core_trimmed.split()[0].strip(".,:;!\"'()")
            first_word_letters = first_word.replace("-", "")
            if not starts_with_action and not (first_word_letters.isalpha() and len(first_word_letters) >= 3):
                skipped_count += 1
                continue
            if normalized_title in seen_titles:
                skipped_count += 1
                continue
            if normalized_title in existing_titles:
                skipped_count += 1
                continue
            if _is_junk_record(title, core_instruction, impact_metric, evidence_snippet):
                skipped_count += 1
                continue
            if _normalize_text(evidence_snippet) not in raw_text_norm:
                skipped_count += 1
                continue
            dedupe_key = (
                category,
                _normalize_text(title),
                _normalize_text(core_instruction),
                _normalize_text(impact_metric),
            )
            if dedupe_key in seen_keys:
                skipped_count += 1
                continue
            if dedupe_key in existing_keys:
                skipped_count += 1
                continue
            records_to_create.append(
                DNARecord(
                    source_event=source_event,
                    category=category,
                    title=title,
                    core_instruction=core_instruction,
                    impact_metric=impact_metric,
                    confidence=confidence,
                    evidence_snippet=evidence_snippet,
                )
            )
            seen_keys.add(dedupe_key)
            seen_titles.add(normalized_title)
            existing_keys.add(dedupe_key)
            existing_titles.add(normalized_title)

        created = DNARecord.objects.bulk_create(records_to_create)

    return created, skipped_count


def replicate_dna_to_event(target_event, records_to_replicate, initiated_by=None):
    """
    Adapts DNA records to a target event and stores DNAUsage entries.
    Returns a list of DNAUsage objects.
    """
    usages = []

    for dna_record in records_to_replicate:
        usage, created = DNAUsage.objects.get_or_create(
            target_event=target_event,
            dna_record=dna_record,
            defaults={
                "adaptation_notes": "",
                "status": "DRAFT",
                "initiated_by": initiated_by if initiated_by and initiated_by.is_authenticated else None,
            },
        )

        if usage.status == "EVALUATED":
            usages.append(usage)
            continue

        prompt = prompts.get_replicate_prompt(target_event, dna_record)
        try:
            adaptation = gemini.generate_content(prompt, as_json=False) or ""
        except Exception as exc:
            logger.warning(
                "Gemini replicate failed, using fallback. event_id=%s dna_record_id=%s reason=%s",
                target_event.id,
                dna_record.id,
                _classify_gemini_error(exc),
            )
            adaptation = (
                f"Fallback adaptation based on historical decision '{dna_record.title}': "
                f"{dna_record.core_instruction}"
            )[:1000]
        stats = DNAUsage.objects.filter(
            dna_record=dna_record,
            efficiency_score__isnull=False,
        ).aggregate(
            avg_score=Avg("efficiency_score"),
            rated_count=Count("efficiency_score"),
        )
        avg_score = stats.get("avg_score")
        rated_count = int(stats.get("rated_count") or 0)
        explanation = dna_reasoning.explain_dna_recommendation(
            target_event=target_event,
            dna_record=dna_record,
            avg_score=avg_score,
            rated_count=rated_count,
        )
        if explanation["status"] == "RISKY":
            avg_display = f"{avg_score:.1f}" if avg_score is not None else "N/A"
            warning = (
                "WARNING: This insight performed poorly in past events "
                f"(avg {avg_display}/10 from {rated_count} ratings). Use with caution.\n"
            )
            adaptation = f"{warning}{adaptation}" if adaptation else warning.rstrip("\n")

        update_fields = []
        if adaptation:
            usage.adaptation_notes = adaptation
            update_fields.append("adaptation_notes")
        if usage.status in {"DRAFT", "APPLIED"}:
            usage.status = "APPLIED"
            update_fields.append("status")
        if initiated_by and initiated_by.is_authenticated and usage.initiated_by_id is None:
            usage.initiated_by = initiated_by
            update_fields.append("initiated_by")
        if update_fields:
            usage.save(update_fields=update_fields)
        usages.append(usage)

    return usages


def decide_dna_for_event(*, target_event, query: str | None, top_k: int = 5) -> dict:
    """
    Select and explain DNA candidates for a target event.
    """
    try:
        top_k = int(top_k)
    except (TypeError, ValueError):
        top_k = 5
    top_k = max(1, min(10, top_k))

    min_pax = target_event.attendees_count * 0.5
    max_pax = target_event.attendees_count * 1.5

    queryset = DNARecord.objects.filter(
        source_event__attendees_count__range=(min_pax, max_pax),
        source_event__event_format=target_event.event_format,
    )
    if query:
        queryset = queryset.filter(
            Q(title__icontains=query) | Q(core_instruction__icontains=query)
        )

    queryset = queryset.annotate(
        avg_score=Avg("usages__efficiency_score"),
        rated_count=Count("usages__efficiency_score"),
    ).select_related("source_event").order_by(
        F("rated_count").desc(),
        F("avg_score").desc(nulls_last=True),
    )

    records = list(queryset[:top_k])
    candidates = []
    for record in records:
        avg_score = getattr(record, "avg_score", None)
        rated_count = int(getattr(record, "rated_count", 0) or 0)
        explanation = dna_reasoning.explain_dna_recommendation(
            target_event=target_event,
            dna_record=record,
            avg_score=avg_score,
            rated_count=rated_count,
        )
        is_risky, warning_message = build_risk_warning(avg_score)
        candidates.append(
            {
                "id": record.id,
                "title": record.title,
                "category": record.category,
                "impact_metric": record.impact_metric,
                "confidence": record.confidence,
                "evidence_snippet": record.evidence_snippet,
                "avg_score": avg_score,
                "rated_count": rated_count,
                "is_risky": is_risky,
                "warning_message": warning_message,
                "explanation": explanation,
            }
        )

    priority = {"RECOMMENDED": 0, "NEUTRAL": 1, "RISKY": 2}
    candidates.sort(
        key=lambda item: (
            priority.get(item["explanation"]["status"], 1),
            -item["explanation"]["score"],
            -item["rated_count"],
        )
    )

    winner = next(
        (item for item in candidates if item["explanation"]["status"] != "RISKY"),
        None,
    )
    risky = False
    if not winner and candidates:
        winner = candidates[0]
        risky = True

    if winner:
        why = [r["message"] for r in winner["explanation"]["reasons"][:3]]
        tradeoffs = [r["message"] for r in winner["explanation"]["risk_flags"][:2]]
        winner_id = winner["id"]
    else:
        why = []
        tradeoffs = []
        winner_id = None

    return {
        "candidates": candidates,
        "recommendation": {
            "winner_id": winner_id,
            "risky": risky,
            "why": why,
            "tradeoffs": tradeoffs,
        },
    }


def simulate_dna_options(*, target_event, options, team=None) -> dict:
    """
    Compare alternative DNA bundles for a target event.
    """
    option_list = list(options or [])
    all_ids = []
    for option in option_list:
        ids = option.get("dna_record_ids") or []
        all_ids.extend(ids)
    unique_ids = list(dict.fromkeys(all_ids))

    record_map = {}
    if unique_ids:
        queryset = DNARecord.objects.filter(id__in=unique_ids)
        if team is not None:
            queryset = queryset.filter(source_event__team=team)
        queryset = queryset.annotate(
            avg_score=Avg("usages__efficiency_score"),
            rated_count=Count("usages__efficiency_score"),
        ).select_related("source_event")
        record_map = {record.id: record for record in queryset}

    per_record_stats = {
        record.id: {
            "avg_score": getattr(record, "avg_score", None),
            "rated_count": int(getattr(record, "rated_count", 0) or 0),
        }
        for record in record_map.values()
    }

    options_payload = []
    for idx, option in enumerate(option_list, start=1):
        label = option.get("label") or f"Option {idx}"
        ids = option.get("dna_record_ids") or []
        records = [record_map[record_id] for record_id in ids if record_id in record_map]
        evaluation = evaluate_group_variant(target_event, records, per_record_stats)
        options_payload.append(
            {
                "label": label,
                "dna_record_ids": ids,
                "items": evaluation["items"],
                "score": evaluation["score"],
                "base_score": evaluation["base_score"],
                "group_status": evaluation["group_status"],
                "group_score": evaluation["group_score"],
                "risky_count": evaluation["risky_count"],
                "hard_risky_count": evaluation["hard_risky_count"],
                "soft_risky_count": evaluation["soft_risky_count"],
                "coverage": evaluation["coverage"],
                "distinct_categories_count": evaluation["distinct_categories_count"],
                "group_trace": evaluation["group_trace"],
            }
        )

    status_priority = {"RECOMMENDED": 0, "NEUTRAL": 1, "RISKY": 2}
    options_payload.sort(
        key=lambda option: (
            status_priority.get(option["group_status"], 1),
            -option["group_score"],
            option["hard_risky_count"],
            option["soft_risky_count"],
            option["label"],
        )
    )
    winner = options_payload[0] if options_payload else None
    winner_summary = None
    if winner:
        winner_summary = {
            "label": winner["label"],
            "score": winner["score"],
            "risky": winner["risky_count"] > 0,
        }

    return {
        "options": options_payload,
        "ranked_groups": options_payload,
        "winner": winner_summary,
        "decision_trace": [
            f"Received {len(option_list)} groups for simulation",
            f"Loaded {len(unique_ids)} unique DNA records across all groups",
            "Computed per-DNA reasoning explanations (status/score/risk flags)",
            "Computed group scores (base score + hard/soft penalties + coverage bonus)",
            "Sorted groups by status priority, group_score, hard/soft risks, label",
            (
                f"Selected winner: {winner['label']} "
                f"(status={winner['group_status']}, score={winner['group_score']:.2f})"
                if winner
                else "Selected winner: None (status=NONE, score=0.00)"
            ),
        ],
    }


def evaluate_group_variant(target_event, dna_records, per_record_stats) -> dict:
    """
    Evaluate a DNA bundle with deterministic explanations and scoring.
    """
    items = []
    scores = []
    risky_count = 0
    hard_risky_count = 0
    soft_risky_count = 0
    coverage = set()
    for record in dna_records:
        stats = per_record_stats.get(record.id, {})
        avg_score = stats.get("avg_score")
        rated_count = stats.get("rated_count", 0)
        explanation = dna_reasoning.explain_dna_recommendation(
            target_event=target_event,
            dna_record=record,
            avg_score=avg_score,
            rated_count=rated_count,
        )
        is_risky, warning_message = build_risk_warning(avg_score)
        if explanation["status"] == "RISKY":
            risky_count += 1
        risk_codes = {flag["code"] for flag in explanation.get("risk_flags", [])}
        if {"FORMAT_MISMATCH", "REPEATED_FAILURE"} & risk_codes:
            hard_risky_count += 1
        if {"LOW_CONFIDENCE", "SCALE_MISMATCH"} & risk_codes:
            soft_risky_count += 1
        scores.append(explanation["score"])
        items.append(
            {
                "id": record.id,
                "title": record.title,
                "category": record.category,
                "impact_metric": record.impact_metric,
                "confidence": record.confidence,
                "evidence_snippet": record.evidence_snippet,
                "avg_score": avg_score,
                "rated_count": rated_count,
                "is_risky": is_risky,
                "warning_message": warning_message,
                "explanation": explanation,
            }
        )
        coverage.add(record.category)

    base_score = sum(scores) / len(scores) if scores else 0.0
    coverage_list = sorted(coverage)
    coverage_bonus = 0.05 * min(4, max(0, len(coverage_list) - 1))
    hard_penalty = 0.25 * hard_risky_count
    soft_penalty = 0.10 * soft_risky_count
    group_score = base_score - hard_penalty - soft_penalty + coverage_bonus
    group_score = max(0.0, min(1.0, group_score))
    recommended_count = sum(
        1 for item in items if item["explanation"]["status"] == "RECOMMENDED"
    )
    recommended_ratio = (recommended_count / len(items)) if items else 0.0
    if hard_risky_count >= 1:
        group_status = "RISKY"
    elif group_score >= 0.70 and recommended_ratio >= 0.60:
        group_status = "RECOMMENDED"
    else:
        group_status = "NEUTRAL"
    return {
        "items": items,
        "score": group_score,
        "base_score": base_score,
        "group_status": group_status,
        "group_score": group_score,
        "risky_count": risky_count,
        "hard_risky_count": hard_risky_count,
        "soft_risky_count": soft_risky_count,
        "coverage": coverage_list,
        "distinct_categories_count": len(coverage_list),
        "group_trace": [
            f"Base score: {base_score:.2f}",
            f"Hard risks: {hard_risky_count}, Soft risks: {soft_risky_count}",
            f"Coverage: {', '.join(coverage_list)}",
            f"Coverage bonus: {coverage_bonus:.2f}",
            f"Penalties: hard={hard_penalty:.2f}, soft={soft_penalty:.2f}",
            f"Final group_score: {group_score:.2f} | status={group_status}",
        ],
    }
