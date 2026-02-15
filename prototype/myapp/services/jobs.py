from django.db import transaction
from django.utils import timezone

from myapp.models import AsyncJob, DNARecord, Event
from myapp.services import capture_dna_from_text, replicate_dna_to_event
from myapp.services.audit import log_event


def create_job(*, team, actor, job_type, input_payload):
    job = AsyncJob.objects.create(
        team=team,
        actor=actor if actor and actor.is_authenticated else None,
        job_type=job_type,
        status="PENDING",
        input_payload=input_payload or {},
    )
    return job


def run_job(job_id):
    with transaction.atomic():
        job = AsyncJob.objects.select_for_update().get(id=job_id)
        if job.status != "PENDING":
            return job
        job.status = "RUNNING"
        job.updated_at = timezone.now()
        job.save(update_fields=["status", "updated_at"])

    try:
        if job.job_type == "CAPTURE":
            event_id = job.input_payload.get("event_id")
            raw_text = job.input_payload.get("raw_text")
            event = Event.objects.get(id=event_id, team=job.team)
            created, skipped = capture_dna_from_text(event, raw_text)
            output = {
                "processed_records": len(created),
                "skipped_count": skipped,
                "record_ids": [record.id for record in created],
            }
            job.output_payload = output
            job.status = "SUCCEEDED"
            job.error_message = ""
            log_event(
                team=job.team,
                actor=job.actor,
                action="CAPTURE",
                object_type="Event",
                object_id=event.id,
                payload=output,
            )
        elif job.job_type == "REPLICATE":
            event_id = job.input_payload.get("event_id")
            dna_ids = job.input_payload.get("dna_record_ids") or []
            event = Event.objects.get(id=event_id, team=job.team)
            records = DNARecord.objects.filter(id__in=dna_ids, source_event__team=job.team)
            usages = replicate_dna_to_event(event, records, initiated_by=job.actor)
            output = {
                "usage_ids": [usage.id for usage in usages],
                "count": len(usages),
            }
            job.output_payload = output
            job.status = "SUCCEEDED"
            job.error_message = ""
            log_event(
                team=job.team,
                actor=job.actor,
                action="REPLICATE",
                object_type="Event",
                object_id=event.id,
                payload={"dna_record_ids": dna_ids, "count": len(usages)},
            )
        else:
            job.status = "FAILED"
            job.error_message = "Unsupported job type."
    except Exception as exc:
        job.status = "FAILED"
        job.error_message = str(exc)
    finally:
        job.updated_at = timezone.now()
        job.save(update_fields=["status", "output_payload", "error_message", "updated_at"])
    return job
