from __future__ import annotations

import datetime
from typing import Dict, Any

from rest_framework.exceptions import PermissionDenied

from myapp.models import AuditLog, Event, TeamMembership


PLAN_CAPABILITIES: Dict[str, Dict[str, Any]] = {
    "free": {
        "max_teams": 1,
        "max_members": 3,
        "max_contexts_per_month": 10,
        "max_simulations_per_month": 10,
        "pdf_reports": False,
        "share_links": False,
        "governance": False,
        "sla_automation": False,
    },
    "pro": {
        "max_teams": 3,
        "max_members": 10,
        "max_contexts_per_month": 75,
        "max_simulations_per_month": 40,
        "pdf_reports": True,
        "share_links": True,
        "governance": True,
        "sla_automation": False,
    },
    "premium": {
        # 0 means unlimited for assert_* helpers below.
        "max_teams": 0,
        "max_members": 0,
        "max_contexts_per_month": 0,
        "max_simulations_per_month": 0,
        "pdf_reports": True,
        "share_links": True,
        "governance": True,
        "sla_automation": True,
    },
}


def get_plan_capabilities(plan: str) -> Dict[str, Any]:
    """Return static capabilities for a plan without side effects."""
    return PLAN_CAPABILITIES.get(plan, PLAN_CAPABILITIES["free"]).copy()


def get_team_plan(team) -> str:
    settings_obj = getattr(team, "settings", None)
    if not settings_obj:
        return "free"
    return getattr(settings_obj, "plan", "free") or "free"


def assert_plan_feature(team, feature: str, message: str) -> None:
    caps = get_plan_capabilities(get_team_plan(team))
    if not bool(caps.get(feature)):
        raise PermissionDenied(message)


def assert_member_limit(team) -> None:
    caps = get_plan_capabilities(get_team_plan(team))
    max_members = int(caps.get("max_members", 0) or 0)
    if max_members <= 0:
        return
    current = TeamMembership.objects.filter(team=team).count()
    if current >= max_members:
        raise PermissionDenied(f"Plan member limit reached ({max_members}).")


def assert_context_limit(team) -> None:
    caps = get_plan_capabilities(get_team_plan(team))
    max_contexts = int(caps.get("max_contexts_per_month", 0) or 0)
    if max_contexts <= 0:
        return
    today = datetime.date.today()
    month_start = today.replace(day=1)
    if today.month == 12:
        next_month = datetime.date(today.year + 1, 1, 1)
    else:
        next_month = datetime.date(today.year, today.month + 1, 1)
    current = Event.objects.filter(
        team=team,
        date__gte=month_start,
        date__lt=next_month,
    ).count()
    if current >= max_contexts:
        raise PermissionDenied(f"Monthly context limit reached ({max_contexts}).")


def assert_simulation_limit(team) -> None:
    caps = get_plan_capabilities(get_team_plan(team))
    max_simulations = int(caps.get("max_simulations_per_month", 0) or 0)
    if max_simulations <= 0:
        return
    now = datetime.datetime.now(datetime.timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    current = AuditLog.objects.filter(
        team=team,
        action="REPLICATE",
        object_type="Simulation",
        created_at__gte=month_start,
    ).count()
    if current >= max_simulations:
        raise PermissionDenied(f"Monthly simulation limit reached ({max_simulations}).")
