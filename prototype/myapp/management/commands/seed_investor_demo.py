import datetime
import random

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from myapp.models import DNARecord, DNAUsage, Event, Team, TeamMembership, TeamSettings
from myapp.services.dqs_snapshots import compute_weekly_snapshot


class Command(BaseCommand):
    help = "Seed investor-ready demo data: team, contexts, decisions, risky patterns, and 12-week DQS snapshots."

    def add_arguments(self, parser):
        parser.add_argument("--team-name", type=str, default="Investor Demo Team 1")
        parser.add_argument("--seed", type=int, default=20260201)
        parser.add_argument(
            "--keep-existing",
            action="store_true",
            help="Do not reset existing demo team data before seeding.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        team_name = options["team_name"]
        keep_existing = bool(options["keep_existing"])
        random.seed(options["seed"])

        if not keep_existing:
            Team.objects.filter(name=team_name).delete()

        team, _ = Team.objects.get_or_create(name=team_name)
        TeamSettings.objects.update_or_create(
            team=team,
            defaults={
                "default_report_days": 60,
                "evaluation_scale_max": 10,
                "min_evaluation_coverage": "0.70",
                "allow_share_links": True,
                "share_link_ttl_hours": 168,
                "data_retention_months": 12,
                "snapshot_frequency": "weekly",
                "governance_enabled": True,
                "min_evaluated_decisions": 5,
                "risk_escalation_weeks": 4,
                "executive_only_insights": True,
                "weekly_summary_enabled": True,
                "quality_decline_alert_enabled": True,
            },
        )

        User = get_user_model()
        demo_user, _ = User.objects.get_or_create(
            username="investor_demo",
            defaults={"email": "investor.demo@example.com"},
        )
        if not demo_user.check_password("DemoPass123!"):
            demo_user.set_password("DemoPass123!")
            demo_user.save(update_fields=["password"])
        TeamMembership.objects.get_or_create(
            user=demo_user,
            team=team,
            defaults={"role": "OWNER"},
        )

        today = datetime.date.today()
        context_specs = [
            ("Q4 Onboarding Flow Review", "Post-launch review of onboarding friction.", "ONLINE", 420, True, 140),
            ("Activation Funnel Experiment A", "A/B test on activation checklist sequencing.", "ONLINE", 360, True, 126),
            ("SME Credit Scoring Release", "Release retrospective for scoring UX and policy gating.", "HYBRID", 510, True, 112),
            ("KYC Recovery Campaign", "Recovery campaign for stalled KYC users.", "ONLINE", 300, True, 98),
            ("Instant Transfer Rollout", "Rollout analysis for transfer speed and drop-off.", "OFFLINE", 650, True, 84),
            ("Referral Incentive Update", "Retro for referral incentive and conversion quality.", "HYBRID", 480, True, 70),
            ("Spring Growth Planning", "Planned context for upcoming growth decisions.", "ONLINE", 540, False, -7),
            ("Retention Push Planning", "Planned context for retention and lifecycle messaging.", "HYBRID", 430, False, -21),
        ]

        events = []
        for title, description, fmt, attendees, is_completed, days_ago in context_specs:
            event = Event.objects.create(
                team=team,
                title=title,
                description=description,
                event_format=fmt,
                attendees_count=attendees,
                date=today - datetime.timedelta(days=days_ago),
                is_completed=is_completed,
            )
            events.append(event)

        completed_events = [event for event in events if event.is_completed]
        planning_events = [event for event in events if not event.is_completed]
        target_events = planning_events + completed_events[:2]

        categories = ["LOGISTICS", "MARKETING", "CONTENT", "TECH", "BUDGET", "RISKS"]
        confidences = ["HIGH", "MEDIUM", "LOW"]

        dna_records = []
        # 36 varied decisions
        for idx in range(36):
            source_event = completed_events[idx % len(completed_events)]
            category = categories[idx % len(categories)]
            dna_records.append(
                DNARecord.objects.create(
                    source_event=source_event,
                    category=category,
                    title=f"{category.title()} playbook v{idx + 1} for {source_event.title}",
                    core_instruction=(
                        f"Run decision checklist step {idx + 1}: define owner, scope, and rollback trigger for "
                        f"{source_event.title.lower()}."
                    ),
                    impact_metric=f"Improved {category.lower()} metric by {8 + (idx % 21)}%.",
                    confidence=confidences[idx % len(confidences)],
                    evidence_snippet=f"Observed in retrospective note #{idx + 1}.",
                )
            )

        # 9 risky-pattern decisions (3 patterns x 3 records)
        risky_patterns = [
            ("Onboarding verification delay", "RISKS", "Repeated verification handoff delays increased activation drop-off."),
            ("Activation checklist missing", "CONTENT", "Missing activation checklist steps caused inconsistent onboarding."),
            ("Rollout monitoring gap", "TECH", "Rollout monitoring gaps delayed detection of conversion regressions."),
        ]
        risky_records = []
        for pattern_idx, (pattern_title, category, instruction) in enumerate(risky_patterns, start=1):
            for variant in range(1, 4):
                source_event = completed_events[(pattern_idx + variant) % len(completed_events)]
                risky_records.append(
                    DNARecord.objects.create(
                        source_event=source_event,
                        category=category,
                        title=f"{pattern_title} case {variant}",
                        core_instruction=instruction,
                        impact_metric=f"Activation decreased by {12 + variant + pattern_idx}%.",
                        confidence="MEDIUM",
                        evidence_snippet=f"Repeated issue in {source_event.title}.",
                    )
                )

        all_records = dna_records + risky_records

        created_usages = []
        evaluated_usages = []

        def _create_usage(*, target_event, dna_record, status, score, notes):
            usage, created = DNAUsage.objects.get_or_create(
                target_event=target_event,
                dna_record=dna_record,
                defaults={
                    "status": status,
                    "adaptation_notes": notes,
                    "efficiency_score": score,
                    "initiated_by": demo_user,
                },
            )
            if created:
                created_usages.append(usage)
                if status == "EVALUATED":
                    evaluated_usages.append(usage)
            return usage

        # 9 evaluated low-score usages to form 3 recurring risky patterns
        for idx, record in enumerate(risky_records):
            _create_usage(
                target_event=target_events[idx % len(target_events)],
                dna_record=record,
                status="EVALUATED",
                score=2 + (idx % 2),  # 2..3
                notes="Applied with known constraints; outcome remained below target.",
            )

        # 6 evaluated solid usages for balance (total evaluated = 15)
        for idx in range(6):
            record = dna_records[idx * 2]
            _create_usage(
                target_event=target_events[(idx + 1) % len(target_events)],
                dna_record=record,
                status="EVALUATED",
                score=7 + (idx % 3),  # 7..9
                notes="Adapted with tighter scope and explicit owner handoff.",
            )

        # Additional applied/draft usages to make operating dataset realistic
        for idx in range(20):
            record = all_records[(idx * 3) % len(all_records)]
            status = "APPLIED" if idx % 2 == 0 else "DRAFT"
            score = None
            _create_usage(
                target_event=target_events[(idx + 2) % len(target_events)],
                dna_record=record,
                status=status,
                score=score,
                notes="Prepared for upcoming context; pending outcome evaluation.",
            )

        # Backdate evaluated usages across the last 12 weeks for trend snapshots
        week_starts = []
        for week_offset in range(12, 0, -1):
            week_start = today - datetime.timedelta(days=week_offset * 7)
            week_starts.append(week_start)

        for idx, usage in enumerate(evaluated_usages):
            week_start = week_starts[idx % len(week_starts)]
            date_value = week_start + datetime.timedelta(days=idx % 5)
            aware_dt = timezone.make_aware(datetime.datetime.combine(date_value, datetime.time(hour=10)))
            DNAUsage.objects.filter(id=usage.id).update(initiated_at=aware_dt)

        # Generate 12 weekly DQS snapshots
        for week_start in week_starts:
            week_end = week_start + datetime.timedelta(days=6)
            compute_weekly_snapshot(team, week_start, week_end)

        self.stdout.write(self.style.SUCCESS("Investor demo seed completed."))
        self.stdout.write(f"Team: {team.name} (id={team.id})")
        self.stdout.write(f"Decision contexts: {Event.objects.filter(team=team).count()} (completed={len(completed_events)}, planning={len(planning_events)})")
        self.stdout.write(f"Decisions (DNARecord): {DNARecord.objects.filter(source_event__team=team).count()}")
        self.stdout.write(f"Applied decisions (DNAUsage): {DNAUsage.objects.filter(target_event__team=team).count()}")
        self.stdout.write(f"Evaluated decisions: {DNAUsage.objects.filter(target_event__team=team, status='EVALUATED').count()}")
        self.stdout.write(
            f"DQS snapshots (weekly): {team.dqs_snapshots.count()} | demo login: investor_demo / DemoPass123!"
        )
