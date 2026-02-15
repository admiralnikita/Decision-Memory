from __future__ import annotations

import datetime
from io import BytesIO
from typing import Any, Iterable

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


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


def render_decision_report_pdf(*, target_event, simulate_payload=None, decision_payload=None) -> bytes:
    """
    Render a decision report as a PDF and return it as bytes.
    """
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, title="Event DNA — Decision Report")
    styles = getSampleStyleSheet()

    story = []
    story.append(Paragraph("Event DNA — Decision Report", styles["Title"]))
    story.append(Spacer(1, 12))

    event_lines = [
        f"Target event: {_safe_text(target_event.title)}",
        f"Format: {_safe_text(target_event.event_format)}",
        f"Attendees: {_safe_text(target_event.attendees_count)}",
        f"Date: {_safe_text(target_event.date)}",
    ]
    story.append(Paragraph("<br />".join(event_lines), styles["BodyText"]))
    story.append(Spacer(1, 12))

    if simulate_payload:
        winner = simulate_payload.get("winner") or {}
        story.append(Paragraph("Simulation Winner", styles["Heading2"]))
        story.append(
            Paragraph(
                f"Label: {_safe_text(winner.get('label'))} | "
                f"Score: {_safe_text(winner.get('score'))} | "
                f"Status: {_safe_text(winner.get('status'))}",
                styles["BodyText"],
            )
        )
        story.append(Spacer(1, 10))

        ranked_groups = simulate_payload.get("ranked_groups") or []
        if ranked_groups:
            story.append(Paragraph("Ranked Groups", styles["Heading3"]))
            table_data = [
                ["Label", "Status", "Score", "Hard Risks", "Soft Risks", "Coverage"]
            ]
            for group in ranked_groups:
                coverage = ", ".join(group.get("coverage") or [])
                table_data.append(
                    [
                        group.get("label"),
                        group.get("group_status") or group.get("status"),
                        group.get("group_score") or group.get("score"),
                        group.get("hard_risky_count"),
                        group.get("soft_risky_count"),
                        coverage,
                    ]
                )
            story.append(_build_table(table_data))
            story.append(Spacer(1, 10))

        trace = simulate_payload.get("decision_trace") or []
        if trace:
            story.append(Paragraph("Decision Trace", styles["Heading3"]))
            trace_text = "<br />".join(_safe_text(line) for line in trace)
            story.append(Paragraph(trace_text, styles["BodyText"]))
            story.append(Spacer(1, 10))

    elif decision_payload:
        recommendation = decision_payload.get("recommendation") or {}
        candidates = decision_payload.get("candidates") or []
        winner_id = recommendation.get("winner_id")
        winner_item = next((item for item in candidates if item.get("id") == winner_id), None)
        story.append(Paragraph("Decision Winner", styles["Heading2"]))
        if winner_item:
            story.append(
                Paragraph(
                    f"Title: {_safe_text(winner_item.get('title'))} | "
                    f"Status: {_safe_text(winner_item.get('explanation', {}).get('status'))} | "
                    f"Score: {_safe_text(winner_item.get('explanation', {}).get('score'))}",
                    styles["BodyText"],
                )
            )
        else:
            story.append(Paragraph("No winner available.", styles["BodyText"]))
        story.append(Spacer(1, 10))

        if candidates:
            story.append(Paragraph("Candidates", styles["Heading3"]))
            table_data = [["Title", "Status", "Score", "Avg Score", "Rated Count"]]
            for item in candidates:
                explanation = item.get("explanation") or {}
                table_data.append(
                    [
                        item.get("title"),
                        explanation.get("status"),
                        explanation.get("score"),
                        item.get("avg_score"),
                        item.get("rated_count"),
                    ]
                )
            story.append(_build_table(table_data))
            story.append(Spacer(1, 10))

    timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    story.append(Spacer(1, 12))
    story.append(Paragraph(f"Generated: {timestamp}", styles["Normal"]))

    doc.build(story)
    return buffer.getvalue()
