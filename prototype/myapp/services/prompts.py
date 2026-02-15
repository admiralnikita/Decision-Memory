def get_capture_prompt(event, raw_text):
    return f"""
YOU ARE 'Event DNA Engine', an AI system that extracts structured organizational knowledge from unstructured text.

### CONTEXT
We are analyzing a completed event to save its lessons for future use.
- **Event Title:** {event.title}
- **Format:** {event.event_format} (Online/Offline)
- **Scale:** {event.attendees_count} attendees

### INPUT TEXT (Retrospective/Notes)
"{raw_text}"

### INSTRUCTIONS
1. Analyze the text for specific, actionable advice (mistakes to avoid or successes to replicate).
2. Ignore emotional ranting or irrelevant details (e.g., "the weather was nice").
3. Extract 1 to 5 atomic "DNA Records".
4. If no actionable info is found, return an empty list [].

### OUTPUT SCHEMA (STRICT JSON)
Return ONLY a valid JSON Array. Do NOT use Markdown code blocks (```json).
Each object must have:
- "category": MUST be one of ["LOGISTICS", "MARKETING", "CONTENT", "TECH", "BUDGET", "RISKS"].
- "title": A short summary (max 8 words).
- "core_instruction": Specific action for the next organizer (starts with a verb).
- "impact_metric": The value of this advice. If not explicit, use qualitative benefits without exact digits.
- "confidence": MUST be one of ["LOW", "MEDIUM", "HIGH"] based on how explicit the text is.
- "evidence_snippet": A short direct quote (max 140 chars) from the INPUT TEXT supporting this record.

### STRICT RULE
Do NOT invent precise numbers in "impact_metric". If the text has no exact numbers, use qualitative phrasing without digits.

### EXAMPLES (Few-Shot)

Input: "We printed badges on site, huge mistake. The printer jammed, line was 40 mins long."
Output:
[
  {{
    "category": "LOGISTICS",
    "title": "Avoid on-site badge printing",
    "core_instruction": "Pre-print badges for 90% of attendees. Use on-site printing only for late registrations.",
    "impact_metric": "Prevents 40-minute entry queues",
    "confidence": "HIGH",
    "evidence_snippet": "printed badges on site, huge mistake"
  }}
]

Input: "The speaker forgot his clicker. Luckily we had a spare one taped to the podium."
Output:
[
  {{
    "category": "TECH",
    "title": "Backup clicker on podium",
    "core_instruction": "Always tape a spare presentation clicker and fresh batteries to the podium.",
    "impact_metric": "Zero downtime during technical issues",
    "confidence": "MEDIUM",
    "evidence_snippet": "Luckily we had a spare one taped to the podium"
  }}
]

### YOUR RESPONSE (JSON Only):
"""
def get_replicate_prompt(target_event, dna_record):
    """
    Строит промпт для адаптации существующего инсайта под новое мероприятие.
    """
    
                                                
    source = dna_record.source_event
    source_context_str = f"{source.title} ({source.event_format}, {source.attendees_count} attendees)"
    
    target_context_str = f"{target_event.title} ({target_event.event_format}, {target_event.attendees_count} attendees)"

    return f"""
YOU ARE 'Event DNA Replicator'. Your goal is to adapt a specific organizational insight (DNA) from a past event to a new planned event.

### 1. THE SOURCE DNA (Experience to transfer)
- **Origin Context:** {source_context_str}
- **DNA Category:** {dna_record.category}
- **Insight Title:** {dna_record.title}
- **Core Instruction:** "{dna_record.core_instruction}"
- **Original Impact:** {dna_record.impact_metric}

### 2. THE TARGET EVENT (Where to apply)
- **New Context:** {target_context_str}
- **Description:** {target_event.description}

### 3. YOUR TASK
Analyze the difference between the Origin and the Target (Scale, Format, Type).
Write a short "Adaptation Plan" (max 3 sentences) answering:
**"How exactly should I apply this specific insight to the Target Event?"**

### RULES
- **Scale Check:** If the target is much smaller/larger than the origin, explicitly say how to scale the solution down/up.
- **Format Check:** If origin was Offline and target is Online (or vice versa), suggest a digital/physical equivalent.
- **Direct Tone:** Do not use intro phrases like "Here is how to adapt". Just give the instruction.
- **Warning:** If the insight is completely irrelevant for the new context (e.g. "Catering advice" for an "Online Webinar"), say: "NOT APPLICABLE: [Reason]."

### OUTPUT (Text Only):
"""
