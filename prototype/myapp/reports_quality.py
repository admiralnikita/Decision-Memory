from __future__ import annotations

import datetime
from io import BytesIO
from typing import Any, Iterable

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _safe_text(value: Any) -> str:
    if value is None:
        return "-"
    return str(value)


def _build_table(data: Iterable[Iterable[Any]]) -> Table:
    table = Table([[ _safe_text(cell) for cell in row ] for row in data])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2f6")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#1f2933")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d9e2ec")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    return table


def _level_color(level: str):
    normalized = (level or "").upper()
    if normalized == "STRONG":
        return "#0f8b5f"
    if normalized == "MODERATE":
        return "#d6942c"
    if normalized == "NEEDS_ATTENTION":
        return "#d35757"
    return "#526176"


def _level_label(level: str) -> str:
    normalized = (level or "").upper()
    if normalized == "STRONG":
        return "Strong"
    if normalized == "MODERATE":
        return "Moderate"
    if normalized == "NEEDS_ATTENTION":
        return "Needs attention"
    return "Insufficient data"


def _format_metric(value: Any) -> str:
    if value is None:
        return "-"
    if isinstance(value, float):
        return f"{value:.2f}"
    return str(value)


def _build_metric_cards(metrics: dict[str, Any]) -> Table:
    cards = [
        ("Contexts", _format_metric(metrics.get("contexts_count"))),
        ("Decisions", _format_metric(metrics.get("usages_total"))),
        ("Evaluated", _format_metric(metrics.get("usages_evaluated"))),
        ("Avg effectiveness", _format_metric(metrics.get("avg_efficiency_score"))),
        ("SLA overdue", _format_metric(metrics.get("overdue_sla"))),
        ("SLA due soon", _format_metric(metrics.get("due_soon_sla"))),
        ("High-risk patterns", _format_metric(metrics.get("high_risk_patterns"))),
        ("Worsening patterns", _format_metric(metrics.get("worsening_patterns"))),
        ("Applied", _format_metric(metrics.get("usages_applied"))),
    ]
    rows = []
    for i in range(0, len(cards), 3):
        row = []
        for title, value in cards[i:i + 3]:
            cell = Table(
                [[title], [value]],
                colWidths=[160],
                rowHeights=[18, 24],
            )
            cell.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f8fbff")),
                        ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#d9e2ec")),
                        ("ALIGN", (0, 0), (-1, 0), "LEFT"),
                        ("ALIGN", (0, 1), (-1, 1), "CENTER"),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica"),
                        ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, 0), 8),
                        ("FONTSIZE", (0, 1), (-1, 1), 12),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#526176")),
                        ("TEXTCOLOR", (0, 1), (-1, 1), colors.HexColor("#102a43")),
                        ("BOTTOMPADDING", (0, 1), (-1, 1), 4),
                    ]
                )
            )
            row.append(cell)
        while len(row) < 3:
            row.append("")
        rows.append(row)
    table = Table(rows, colWidths=[166, 166, 166], hAlign="LEFT")
    table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    return table


def _build_level_badge(level: str) -> Table:
    badge = Table([[_level_label(level)]], colWidths=[138], rowHeights=[22])
    badge.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(_level_color(level))),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ]
        )
    )
    return badge


def _signal_score(value: str) -> int:
    normalized = (value or "").upper()
    if normalized == "GOOD":
        return 2
    if normalized == "MEDIUM":
        return 1
    return 0


def _draw_page_chrome(canvas, doc):
    canvas.saveState()
    page_width, page_height = letter
    canvas.setFillColor(colors.HexColor("#0f2744"))
    canvas.rect(0, page_height - 58, page_width, 58, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 13)
    canvas.drawString(doc.leftMargin, page_height - 36, "Decision Quality Report")
    canvas.setFont("Helvetica", 8)
    canvas.drawRightString(page_width - doc.rightMargin, page_height - 36, "Executive view")
    canvas.setStrokeColor(colors.HexColor("#d9e2ec"))
    canvas.setLineWidth(0.6)
    canvas.line(doc.leftMargin, 26, page_width - doc.rightMargin, 26)
    canvas.setFillColor(colors.HexColor("#526176"))
    canvas.setFont("Helvetica", 8)
    canvas.drawString(doc.leftMargin, 14, "Decision Memory Platform")
    canvas.drawRightString(page_width - doc.rightMargin, 14, f"Page {canvas.getPageNumber()}")
    canvas.restoreState()


def render_decision_quality_report_pdf(
    *,
    team_name: str,
    period_label: str,
    dqs_payload: dict,
    trend_items: list[dict],
    top_risks: list[dict],
    recommended_focus: list[str],
    metrics: dict | None = None,
    appendix: dict | None = None,
    edition: str = "standard",
) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        title="Decision Quality Report",
        leftMargin=28,
        rightMargin=28,
        topMargin=76,
        bottomMargin=32,
    )
    styles = getSampleStyleSheet()
    title = ParagraphStyle(
        "ReportTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=20,
        textColor=colors.HexColor("#102a43"),
    )
    body = ParagraphStyle(
        "ReportBody",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor("#243b53"),
    )
    muted = ParagraphStyle(
        "ReportMuted",
        parent=body,
        fontSize=8.5,
        textColor=colors.HexColor("#526176"),
    )
    h2 = ParagraphStyle(
        "ReportH2",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12.5,
        textColor=colors.HexColor("#102a43"),
        spaceAfter=6,
    )
    h3 = ParagraphStyle(
        "ReportH3",
        parent=styles["Heading3"],
        fontName="Helvetica-Bold",
        fontSize=11,
        textColor=colors.HexColor("#243b53"),
        spaceAfter=4,
    )
    center_muted = ParagraphStyle(
        "CenterMuted",
        parent=muted,
        alignment=TA_CENTER,
    )
    fine = ParagraphStyle(
        "Fine",
        parent=muted,
        fontSize=8,
        textColor=colors.HexColor("#7b8794"),
    )

    investor_mode = (edition or "standard").lower() == "investor"

    story = []
    story.append(Paragraph("Investor Edition: Team Decision Health Snapshot" if investor_mode else "Team Decision Health Snapshot", title))
    story.append(Spacer(1, 6))
    header_lines = [
        f"<b>Team:</b> {_safe_text(team_name)}",
        f"<b>Period:</b> {_safe_text(period_label)}",
        f"<b>Generated:</b> {_safe_text(datetime.datetime.now().strftime('%Y-%m-%d %H:%M'))}",
    ]
    story.append(Paragraph("<br />".join(header_lines), body))
    story.append(Spacer(1, 14))

    metrics = metrics or {}
    scorecard = Table(
        [
            ["Decision Quality Level", _level_label(_safe_text(dqs_payload.get("level")))],
            ["Report period", _safe_text(period_label)],
            ["Generated at", _safe_text(datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))],
        ],
        colWidths=[170, 328],
    )
    scorecard.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f7fbff")),
                ("BOX", (0, 0), (-1, -1), 0.8, colors.HexColor("#c6d4e1")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d9e2ec")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
                ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#334e68")),
                ("TEXTCOLOR", (1, 0), (1, -1), colors.HexColor("#102a43")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(scorecard)
    story.append(Spacer(1, 12))

    story.append(Paragraph("Executive Overview", h2))
    story.append(_build_metric_cards(metrics))
    story.append(Spacer(1, 12))

    story.append(Paragraph("Decision Quality", h2))
    dqs_level = _safe_text(dqs_payload.get("level"))
    level_color = _level_color(dqs_level)
    story.append(_build_level_badge(dqs_level))
    story.append(Spacer(1, 6))
    story.append(
        Paragraph(
            f"<b>Level:</b> <font color='{level_color}'>{dqs_level}</font><br />"
            f"<b>Summary:</b> {_safe_text(dqs_payload.get('summary'))}",
            body,
        )
    )
    story.append(Spacer(1, 10))

    signals = dqs_payload.get("signals") or {}
    if signals:
        story.append(Paragraph("Signals", h3))
        signal_table = [
            ["Signal", "Rating", "What it means"],
            [
                "Evaluation discipline",
                signals.get("evaluation_discipline"),
                "How consistently teams evaluate applied decisions.",
            ],
            [
                "Outcome quality",
                signals.get("outcome_quality"),
                "Average effectiveness of evaluated decisions.",
            ],
            [
                "Risk direction",
                signals.get("risk_direction"),
                "Whether risk patterns are improving or worsening.",
            ],
            [
                "Repetition penalty",
                signals.get("repetition_penalty"),
                "Frequency of repeating low-outcome decision patterns.",
            ],
        ]
        signal_tbl = _build_table(signal_table)
        signal_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#fcfdff")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#fcfdff"), colors.HexColor("#f8fbff")]),
                ]
            )
        )
        story.append(signal_tbl)
        summary_score = (
            _signal_score(str(signals.get("evaluation_discipline")))
            + _signal_score(str(signals.get("outcome_quality")))
            + _signal_score(str(signals.get("risk_direction")))
            + _signal_score(str(signals.get("repetition_penalty")))
        )
        score_rows = [
            ["Signal score", f"{summary_score}/8", "Interpretation"],
            [
                "Readiness index",
                "High" if summary_score >= 6 else ("Medium" if summary_score >= 3 else "Low"),
                "Combined signal quality across discipline, outcomes, risk, and repetition.",
            ],
        ]
        score_tbl = _build_table(score_rows)
        score_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e8f7ff")),
                    ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#f8fbff")),
                ]
            )
        )
        story.append(Spacer(1, 8))
        story.append(score_tbl)
        story.append(Spacer(1, 10))

    story.append(Paragraph("Trend (last 8 weeks)", h3))
    if trend_items:
        trend_table = [["Week start", "Week end", "Level"]]
        for item in trend_items:
            trend_table.append(
                [
                    item.get("period_start"),
                    item.get("period_end"),
                    item.get("level"),
                ]
            )
        story.append(_build_table(trend_table))

        strip_levels = [str(item.get("level") or "INSUFFICIENT_DATA") for item in trend_items[-8:]]
        if strip_levels:
            strip = Table([[lvl[:1] if lvl != "INSUFFICIENT_DATA" else "?" for lvl in strip_levels]])
            strip_style = [
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
            for idx, lvl in enumerate(strip_levels):
                strip_style.append(("BACKGROUND", (idx, 0), (idx, 0), colors.HexColor(_level_color(lvl))))
            strip.setStyle(TableStyle(strip_style))
            story.append(Spacer(1, 6))
            story.append(strip)
            story.append(Spacer(1, 4))
            story.append(Paragraph("S=Strong, M=Moderate, N=Needs attention, ?=Insufficient data", center_muted))

        counts = {"STRONG": 0, "MODERATE": 0, "NEEDS_ATTENTION": 0, "INSUFFICIENT_DATA": 0}
        for item in trend_items:
            key = str(item.get("level") or "INSUFFICIENT_DATA")
            counts[key] = counts.get(key, 0) + 1
        story.append(Spacer(1, 6))
        story.append(
            Paragraph(
                "Distribution: "
                f"Strong {counts.get('STRONG', 0)} · "
                f"Moderate {counts.get('MODERATE', 0)} · "
                f"Needs attention {counts.get('NEEDS_ATTENTION', 0)} · "
                f"Insufficient {counts.get('INSUFFICIENT_DATA', 0)}",
                muted,
            )
        )
    else:
        story.append(Paragraph("No weekly snapshots available for this period.", body))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Top Risks", h3))
    if top_risks:
        risk_table = [["Pattern", "Category", "Risk", "Trend", "Occurrences", "Avg score"]]
        for risk in top_risks:
            risk_table.append(
                [
                    risk.get("pattern"),
                    risk.get("category"),
                    risk.get("risk_level"),
                    risk.get("trend"),
                    risk.get("occurrences"),
                    risk.get("avg_score"),
                ]
            )
        risk_tbl = _build_table(risk_table)
        risk_tbl.setStyle(
            TableStyle(
                [
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#fffafa"), colors.HexColor("#fffdfd")]),
                ]
            )
        )
        story.append(risk_tbl)
    else:
        story.append(Paragraph("No top risks detected for this period.", body))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Recommended Focus", h3))
    if recommended_focus:
        focus_lines = "<br />".join(f"• {_safe_text(line)}" for line in recommended_focus)
        story.append(Paragraph(focus_lines, body))
    else:
        story.append(Paragraph("No recommendations available for this period.", body))

    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            "Note: This report is descriptive and based on historical evaluated decisions only. "
            "It does not predict future outcomes.",
            muted,
        )
    )

    appendix = appendix or {}
    top_contexts = appendix.get("top_contexts") or []
    owner_workload = appendix.get("owner_workload") or []
    risk_register = appendix.get("risk_register") or []
    lifecycle_mix = (metrics or {}).get("lifecycle_mix") or {}

    story.append(PageBreak())
    story.append(Paragraph("Operations Appendix (Investor)" if investor_mode else "Operations Appendix", h2))
    story.append(
        Paragraph(
            "Detailed operational view for team leads and executive stakeholders.",
            muted,
        )
    )
    story.append(Spacer(1, 8))

    story.append(Paragraph("Lifecycle Breakdown", h3))
    lifecycle_rows = [["Status", "Count", "Share"]]
    for status_key in ("DRAFT", "APPLIED", "EVALUATED"):
        data = lifecycle_mix.get(status_key) or {}
        lifecycle_rows.append(
            [
                status_key,
                _format_metric(data.get("count")),
                f"{_format_metric(data.get('share'))}%",
            ]
        )
    story.append(_build_table(lifecycle_rows))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Top Contexts by Decision Volume", h3))
    if top_contexts:
        context_rows = [["Context", "Date", "Decisions", "Evaluated", "Avg score"]]
        for item in top_contexts:
            context_rows.append(
                [
                    item.get("title"),
                    item.get("date"),
                    item.get("decisions_count"),
                    item.get("evaluated_count"),
                    _format_metric(item.get("avg_score")),
                ]
            )
        story.append(_build_table(context_rows))
    else:
        story.append(Paragraph("No context-level data for the selected period.", body))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Owner Workload and SLA Risk", h3))
    if owner_workload:
        owner_rows = [["Owner", "Total decisions", "Evaluated", "Overdue"]]
        for item in owner_workload:
            owner_rows.append(
                [
                    item.get("owner_email"),
                    item.get("total"),
                    item.get("evaluated"),
                    item.get("overdue"),
                ]
            )
        story.append(_build_table(owner_rows))
    else:
        story.append(Paragraph("No owner workload data for the selected period.", body))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Risk Register", h3))
    if risk_register:
        register_rows = [["Pattern", "Risk", "Trend", "Occurrences", "Category"]]
        for item in risk_register:
            register_rows.append(
                [
                    item.get("pattern"),
                    item.get("risk_level"),
                    item.get("trend"),
                    item.get("occurrences"),
                    item.get("category"),
                ]
            )
        story.append(_build_table(register_rows))
    else:
        story.append(Paragraph("No risk register items for the selected period.", body))
    story.append(Spacer(1, 10))

    story.append(Paragraph("Board Notes", h3))
    story.append(
        Paragraph(
            "1) Use lifecycle mix to identify operational bottlenecks.<br/>"
            "2) Prioritize risk register items marked HIGH + WORSENING.<br/>"
            "3) Track overdue and due-soon SLA counts weekly to protect execution speed.",
            body,
        )
    )
    story.append(Spacer(1, 8))
    story.append(
        Paragraph(
            "Appendix methodology: all values are derived from team-scoped historical data within the selected period.",
            fine,
        )
    )

    doc.build(story, onFirstPage=_draw_page_chrome, onLaterPages=_draw_page_chrome)
    return buffer.getvalue()
