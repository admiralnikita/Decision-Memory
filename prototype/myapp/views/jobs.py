from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from myapp.models import AsyncJob, DNARecord, Event
from myapp.permissions import IsTeamMember
from myapp.services.jobs import create_job
from myapp.tasks import run_async_job
from myapp.views.common import _require_team


class AsyncJobCreateView(APIView):
    """
    POST /api/jobs/
    body: {"job_type": "CAPTURE"|"REPLICATE", ...payload }
    """
    permission_classes = [IsAuthenticated, IsTeamMember]

    def post(self, request):
        team = _require_team(request)
        job_type = request.data.get("job_type")
        if job_type not in {"CAPTURE", "REPLICATE"}:
            return Response({"error": "Invalid job_type."}, status=status.HTTP_400_BAD_REQUEST)

        if job_type == "CAPTURE":
            event_id = request.data.get("event_id")
            raw_text = request.data.get("raw_text")
            if not event_id or not raw_text:
                return Response({"error": "event_id and raw_text are required."}, status=status.HTTP_400_BAD_REQUEST)
            event = Event.objects.filter(id=event_id, team=team).first()
            if not event:
                return Response({"error": "Event not found."}, status=status.HTTP_404_NOT_FOUND)
            if not event.is_completed:
                return Response(
                    {"error": "Decision context must be completed to capture past decisions."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            input_payload = {"event_id": event.id, "raw_text": raw_text}
        else:
            event_id = request.data.get("event_id")
            dna_ids = request.data.get("dna_record_ids")
            if not event_id or not isinstance(dna_ids, list) or not dna_ids:
                return Response({"error": "event_id and dna_record_ids are required."}, status=status.HTTP_400_BAD_REQUEST)
            event = Event.objects.filter(id=event_id, team=team).first()
            if not event:
                return Response({"error": "Event not found."}, status=status.HTTP_404_NOT_FOUND)
            valid_ids = list(
                DNARecord.objects.filter(id__in=dna_ids, source_event__team=team).values_list("id", flat=True)
            )
            if not valid_ids:
                return Response({"error": "No matching DNA records found."}, status=status.HTTP_404_NOT_FOUND)
            input_payload = {"event_id": event.id, "dna_record_ids": valid_ids}

        job = create_job(
            team=team,
            actor=request.user,
            job_type=job_type,
            input_payload=input_payload,
        )
        run_async_job.apply_async((job.id,))
        return Response(
            {"id": job.id, "status": job.status, "job_type": job.job_type},
            status=status.HTTP_201_CREATED,
        )


class AsyncJobDetailView(APIView):
    """
    GET /api/jobs/{id}/
    """
    permission_classes = [IsAuthenticated, IsTeamMember]

    def get(self, request, pk):
        team = _require_team(request)
        job = AsyncJob.objects.filter(id=pk, team=team).first()
        if not job:
            return Response({"error": "Job not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            {
                "id": job.id,
                "status": job.status,
                "job_type": job.job_type,
                "input_payload": job.input_payload,
                "output_payload": job.output_payload,
                "error_message": job.error_message,
                "created_at": job.created_at,
                "updated_at": job.updated_at,
            },
            status=status.HTTP_200_OK,
        )
