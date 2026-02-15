from django.core.management.base import BaseCommand

from myapp.models import AsyncJob
from myapp.services.jobs import run_job


class Command(BaseCommand):
    help = "Process pending async jobs"

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=10)

    def handle(self, *args, **options):
        limit = options["limit"]
        pending = list(
            AsyncJob.objects.filter(status="PENDING").order_by("created_at")[:limit]
        )
        if not pending:
            self.stdout.write("No pending jobs.")
            return
        for job in pending:
            run_job(job.id)
            self.stdout.write(f"Processed job {job.id} ({job.job_type})")
