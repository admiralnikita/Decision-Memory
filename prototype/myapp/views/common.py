from rest_framework.exceptions import PermissionDenied

from myapp.models import TeamMembership


def _resolve_request_team(request):
    team_id = request.headers.get("X-Team-ID")
    request.team = None
    request.team_membership = None
    if not team_id:
        return None
    if not request.user or not request.user.is_authenticated:
        raise PermissionDenied("Authentication required for team access.")
    membership = TeamMembership.objects.filter(
        user=request.user, team_id=team_id
    ).select_related("team").first()
    if not membership:
        raise PermissionDenied("User is not a member of this team.")
    request.team = membership.team
    request.team_membership = membership
    return membership.team


def _require_team(request):
    team = _resolve_request_team(request)
    if not team:
        raise PermissionDenied("Team header required.")
    return team


def _require_team_membership(request):
    _require_team(request)
    membership = getattr(request, "team_membership", None)
    if not membership:
        raise PermissionDenied("Team membership required.")
    return membership


def _require_owner(request):
    membership = _require_team_membership(request)
    if membership.role != "OWNER":
        raise PermissionDenied("Only team owners can perform this action.")
    return membership
