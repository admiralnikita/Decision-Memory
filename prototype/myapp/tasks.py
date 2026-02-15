import logging

try:
    from celery import shared_task
except Exception:  # Celery not installed
    def shared_task(*_args, **_kwargs):
        def _decorator(func):
            class _DummyTask:
                __wrapped__ = func
                max_retries = 0

                def apply_async(self, *_a, **_k):
                    raise RuntimeError("Celery is not installed.")

            return _DummyTask()

        return _decorator

from myapp.services.jobs import run_job

logger = logging.getLogger(__name__)


@shared_task(
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_backoff_max=300,
    retry_jitter=True,
    max_retries=5,
)
def run_async_job(self, job_id):
    try:
        job = run_job(job_id)
        if job.status == "FAILED":
            raise RuntimeError(job.error_message or "Async job failed")
        return {"job_id": job_id, "status": job.status}
    except Exception as exc:
        retries = getattr(self.request, "retries", 0)
        if retries >= self.max_retries:
            try:
                from myapp.tasks import run_async_job as task
                task.apply_async((job_id,), queue="dead")
            except Exception:
                logger.exception("Failed to enqueue job %s to dead queue", job_id)
        raise exc
