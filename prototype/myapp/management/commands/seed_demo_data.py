import random
import datetime

from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.utils import timezone

from myapp.models import Team, TeamMembership, Event, DNARecord, DNAUsage


class Command(BaseCommand):
    help = "Seed demo data for prototype without clearing existing data."

    def handle(self, *args, **options):
        random.seed(42)
        User = get_user_model()

        team, _ = Team.objects.get_or_create(name="Default Team")
        owner, _ = User.objects.get_or_create(
            username="owner_demo",
            defaults={"email": "owner_demo@example.com"},
        )
        member, _ = User.objects.get_or_create(
            username="member_demo",
            defaults={"email": "member_demo@example.com"},
        )
        TeamMembership.objects.get_or_create(user=owner, team=team, defaults={"role": "OWNER"})
        TeamMembership.objects.get_or_create(user=member, team=team, defaults={"role": "MEMBER"})

        formats = ["ONLINE", "OFFLINE", "HYBRID"]
        categories = ["LOGISTICS", "MARKETING", "CONTENT", "TECH", "BUDGET", "RISKS"]

        stamp = timezone.now().strftime("%Y%m%d%H%M%S")
        # Create completed source contexts
        source_events = []
        for i in range(8):
            title = f"Completed Context {i + 1} • {stamp}"
            event = Event.objects.create(
                team=team,
                title=title,
                description=f"Historical context for {title}.",
                event_format=random.choice(formats),
                attendees_count=random.randint(80, 600),
                date=(timezone.now().date() - datetime.timedelta(days=120 + i * 7)),
                is_completed=True,
            )
            source_events.append(event)

        # Create planned contexts
        planned_events = []
        for i in range(4):
            title = f"Planned Context {i + 1} • {stamp}"
            event = Event.objects.create(
                team=team,
                title=title,
                description=f"Planned context for {title}.",
                event_format=random.choice(formats),
                attendees_count=random.randint(100, 800),
                date=(timezone.now().date() + datetime.timedelta(days=14 + i * 10)),
                is_completed=False,
            )
            planned_events.append(event)

        # DNA Records
        dna_records = []
        for i in range(40):
            src = random.choice(source_events)
            title = f"Decision Insight {i + 1} from {src.title}"
            record = DNARecord.objects.create(
                source_event=src,
                title=title,
                category=random.choice(categories),
                core_instruction=f"Instruction {i + 1} tailored for {src.title}.",
                impact_metric=f"Impact metric {random.randint(8, 35)}%",
                confidence=random.choice(["HIGH", "MEDIUM", "LOW"]),
                evidence_snippet=f"Evidence snippet {i + 1} from {src.title}.",
            )
            dna_records.append(record)

        # DNA Usages across planned contexts
        usages_created = 0
        for event in planned_events:
            for record in random.sample(dna_records, 10):
                usage, created = DNAUsage.objects.get_or_create(
                    target_event=event,
                    dna_record=record,
                    defaults={
                        "status": random.choice(["DRAFT", "APPLIED", "EVALUATED"]),
                        "initiated_by": random.choice([owner, member]),
                        "owner": random.choice([owner, member]),
                        "due_at": timezone.now().date() + datetime.timedelta(days=random.randint(-5, 20)),
                        "adaptation_notes": f"Adaptation notes for {record.title}.",
                        "efficiency_score": None,
                    },
                )
                if created:
                    if usage.status == "EVALUATED":
                        usage.efficiency_score = random.randint(3, 9)
                        usage.save(update_fields=["efficiency_score"])
                    usages_created += 1

        self.stdout.write(self.style.SUCCESS(f"Seed complete. Team={team.id}, DNARecords={len(dna_records)}, Usages added={usages_created}"))
