import datetime

from django.core.management.base import BaseCommand
from django.utils import timezone

from myapp.models import Team
from myapp.services.dqs_snapshots import compute_weekly_snapshot


class Command(BaseCommand):
    help = "Compute weekly Decision Quality Score snapshots for all teams."

    def add_arguments(self, parser):
        parser.add_argument("--weeks", type=int, default=12)

    def handle(self, *args, **options):
        weeks = max(int(options.get("weeks") or 12), 1)
        today = timezone.now().date()
        end_of_week = today - datetime.timedelta(days=today.weekday())
        week_starts = [
            end_of_week - datetime.timedelta(weeks=offset)
            for offset in range(weeks)
        ]

        teams = Team.objects.all()
        total_snapshots = 0
        for team in teams:
            self.stdout.write(f"Team {team.id}: {team.name}")
            for week_start in week_starts:
                week_end = week_start + datetime.timedelta(days=6)
                compute_weekly_snapshot(team, week_start, week_end)
                total_snapshots += 1
            self.stdout.write(f"  snapshots updated: {len(week_starts)}")

        self.stdout.write(self.style.SUCCESS(f"Done. Total snapshots: {total_snapshots}"))
