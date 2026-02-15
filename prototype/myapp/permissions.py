from rest_framework.permissions import BasePermission

from myapp.models import TeamMembership


class IsTeamMember(BasePermission):
    """Require X-Team-ID header and membership in that team."""

    message = "Team header required."

    def has_permission(self, request, view):
        team_id = request.headers.get("X-Team-ID")
        if not team_id:
            return False
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        return TeamMembership.objects.filter(user=user, team_id=team_id).exists()
