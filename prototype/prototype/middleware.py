from __future__ import annotations

from django.conf import settings
from django.utils import timezone

from myapp.models import TeamMembership


class CORSMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response
        self.allowed_origins = set(getattr(settings, "CORS_ALLOWED_ORIGINS", []))

    def __call__(self, request):
        if request.method == "OPTIONS":
            response = self._preflight_response()
        else:
            response = self.get_response(request)
        origin = request.headers.get("Origin")
        if origin in self.allowed_origins:
            response["Access-Control-Allow-Origin"] = origin
            response["Vary"] = "Origin"
            response["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            response["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Team-ID"
            response["Access-Control-Allow-Credentials"] = "true"
        return response

    def _preflight_response(self):
        from django.http import HttpResponse
        return HttpResponse(status=200)


class TeamLastSeenMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        user = getattr(request, "user", None)
        if user and user.is_authenticated and request.path.startswith("/api/"):
            team_id = request.headers.get("X-Team-ID")
            qs = TeamMembership.objects.filter(user=user)
            if team_id:
                qs = qs.filter(team_id=team_id)
            membership = qs.first()
            if membership:
                TeamMembership.objects.filter(pk=membership.pk).update(last_seen=timezone.now())
        return response
