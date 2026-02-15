import datetime
import random

from django.core.management.base import BaseCommand

from myapp.models import DNARecord, DNAUsage, Event


class Command(BaseCommand):
    help = "Seed the database with sample events, DNA records, and usage stats."

    def add_arguments(self, parser):
        parser.add_argument("--events", type=int, default=30)
        parser.add_argument("--dna-per-event", type=int, default=20)
        parser.add_argument("--usages-per-event", type=int, default=12)
        parser.add_argument("--seed", type=int, default=42)

    def handle(self, *args, **options):
        total_events = max(options["events"], 1)
        dna_per_event = max(options["dna_per_event"], 0)
        usages_per_event = max(options["usages_per_event"], 0)
        random.seed(options["seed"])

        format_choices = [choice for choice, _ in Event.FORMAT_CHOICES]
        category_choices = [choice for choice, _ in DNARecord.CATEGORY_CHOICES]
        confidence_choices = [choice for choice, _ in DNARecord.CONFIDENCE_CHOICES]

        created_events = []
        base_date = datetime.date.today() - datetime.timedelta(days=180)
        for idx in range(total_events):
            event_format = random.choice(format_choices)
            is_completed = idx % 3 != 0
            attendees = random.randint(80, 1200)
            event = Event.objects.create(
                title=f"Seed Event {idx + 1}",
                description="Seeded sample event for API validation and load testing.",
                event_format=event_format,
                attendees_count=attendees,
                date=base_date + datetime.timedelta(days=idx * 3),
                is_completed=is_completed,
            )
            created_events.append(event)

        created_dna = []
        for event in created_events:
            if not event.is_completed:
                continue
            records = []
            for idx in range(dna_per_event):
                category = random.choice(category_choices)
                confidence = random.choice(confidence_choices)
                records.append(
                    DNARecord(
                        source_event=event,
                        category=category,
                        title=f"{category.title()} insight {idx + 1} for {event.title}",
                        core_instruction=(
                            f"Create a checklist step {idx + 1} to improve "
                            f"{category.lower()} outcomes for {event.title}."
                        ),
                        impact_metric=f"Improved {category.lower()} outcome by {random.randint(8, 45)}%.",
                        confidence=confidence,
                        evidence_snippet=f"Sample note {idx + 1} from {event.title}.",
                    )
                )
            created_dna.extend(DNARecord.objects.bulk_create(records))

        usage_targets = created_events
        for target_event in usage_targets:
            if not created_dna:
                break
            chosen_records = random.sample(
                created_dna,
                k=min(usages_per_event, len(created_dna)),
            )
            usages = []
            for record in chosen_records:
                efficiency_score = random.randint(1, 10)
                usages.append(
                    DNAUsage(
                        target_event=target_event,
                        dna_record=record,
                        adaptation_notes=(
                            f"Adapted for {target_event.title} with attention to "
                            f"{target_event.event_format.lower()} constraints."
                        ),
                        efficiency_score=efficiency_score,
                    )
                )
            DNAUsage.objects.bulk_create(usages, ignore_conflicts=True)

        self.stdout.write(
            "Seeded "
            f"{len(created_events)} events, "
            f"{len(created_dna)} DNA records, "
            f"{DNAUsage.objects.count()} total DNA usages."
        )
