import datetime

from django.conf import settings
from django.core.management.base import BaseCommand

from myapp import services
from myapp.models import Event


class Command(BaseCommand):
    help = "Verify AI capture integration with a sample text."

    def handle(self, *args, **options):
        if not getattr(settings, "GEMINI_API_KEY", None):
            self.stdout.write("GEMINI_API_KEY is not set; skipping AI capture check.")
            return

        event = Event.objects.filter(is_completed=True).first()
        if not event:
            event = Event.objects.create(
                title="AI Capture Check",
                description="Auto-created event for AI capture verification.",
                event_format="OFFLINE",
                attendees_count=300,
                date=datetime.date.today(),
                is_completed=True,
            )

        raw_text = (
            "We printed badges on site, huge mistake. The printer jammed and lines grew. "
            "We fixed it by pre-printing most badges and keeping a small on-demand station."
        )

        result = services.capture_dna_from_text(event, raw_text)
        if isinstance(result, tuple):
            created_records, skipped_count = result
        else:
            created_records = result
            skipped_count = 0

        self.stdout.write(f"Created DNARecords: {len(created_records)}")
        self.stdout.write(f"Skipped records: {skipped_count}")
        for record in created_records:
            self.stdout.write(
                f"- id={record.id} category={record.category} "
                f"title={record.title!r} confidence={record.confidence} "
                f"evidence_snippet={record.evidence_snippet!r}"
            )
