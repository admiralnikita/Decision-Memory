from django.utils import timezone
from django.db.models import Count, Q

from ..models import DNAUsage, Notification, TeamMembership


def ensure_overdue_notifications(user) -> None:
    """
    Create overdue notifications for the user's owned decisions.
    Deterministic, read-only except for new notifications.
    """
    if not user or not user.is_authenticated:
        return
    today = timezone.now().date()
    overdue_usages = (
        DNAUsage.objects.filter(owner=user, due_at__lt=today)
        .exclude(status="EVALUATED")
        .select_related("target_event", "dna_record")
    )
    for usage in overdue_usages:
        exists = Notification.objects.filter(
            user=user,
            kind="INFO",
            status="ACTIVE",
            data__type="OVERDUE",
            data__usage_id=usage.id,
        ).exists()
        if exists:
            continue
        Notification.objects.create(
            user=user,
            kind="INFO",
            title="Decision overdue",
            message=f"{usage.dna_record.title} is overdue for {usage.target_event.title}.",
            data={
                "type": "OVERDUE",
                "usage_id": usage.id,
                "due_at": usage.due_at.isoformat() if usage.due_at else None,
            },
        )


def ensure_due_soon_notifications(user) -> None:
    """
    Create notifications 24 hours before due_at for the user's owned decisions.
    Deterministic, read-only except for new notifications.
    """
    if not user or not user.is_authenticated:
        return
    today = timezone.now().date()
    due_soon = (
        DNAUsage.objects.filter(owner=user, due_at=today)
        .exclude(status="EVALUATED")
        .select_related("target_event", "dna_record")
    )
    for usage in due_soon:
        exists = Notification.objects.filter(
            user=user,
            kind="INFO",
            status="ACTIVE",
            data__type="DUE_SOON",
            data__usage_id=usage.id,
        ).exists()
        if exists:
            continue
        Notification.objects.create(
            user=user,
            kind="INFO",
            title="Decision due soon",
            message=f"{usage.dna_record.title} is due soon for {usage.target_event.title}.",
            data={
                "type": "DUE_SOON",
                "usage_id": usage.id,
                "due_at": usage.due_at.isoformat() if usage.due_at else None,
            },
        )


def ensure_overdue_escalations(team) -> None:
    """
    Notify all team members if a decision is overdue by 7+ days.
    """
    today = timezone.now().date()
    overdue = (
        DNAUsage.objects.filter(target_event__team=team, due_at__lt=today)
        .exclude(status="EVALUATED")
        .select_related("target_event", "dna_record")
    )
    members = TeamMembership.objects.filter(team=team).select_related("user")
    for usage in overdue:
        if not usage.due_at:
            continue
        if (today - usage.due_at).days < 7:
            continue
        for member in members:
            exists = Notification.objects.filter(
                user=member.user,
                kind="INFO",
                status="ACTIVE",
                data__type="ESCALATION",
                data__usage_id=usage.id,
            ).exists()
            if exists:
                continue
            Notification.objects.create(
                user=member.user,
                kind="INFO",
                title="Decision escalation",
                message=f"{usage.dna_record.title} is overdue by 7+ days in {usage.target_event.title}.",
                data={
                    "type": "ESCALATION",
                    "usage_id": usage.id,
                    "due_at": usage.due_at.isoformat(),
                },
            )


def build_sla_summary(team) -> dict:
    """
    Returns SLA counts and owner workload for a team.
    """
    today = timezone.now().date()
    usages = DNAUsage.objects.filter(target_event__team=team).exclude(status="EVALUATED")
    overdue = usages.filter(due_at__lt=today).count()
    due_soon = usages.filter(due_at=today + timezone.timedelta(days=1)).count()
    on_track = usages.filter(due_at__gt=today + timezone.timedelta(days=1)).count()
    no_due = usages.filter(due_at__isnull=True).count()

    workload = (
        usages.values("owner_id")
        .annotate(
            total=Count("id"),
            overdue=Count("id", filter=Q(due_at__lt=today)),
        )
    )
    owner_map = {}
    for row in workload:
        owner_map[row["owner_id"]] = {"total": row["total"], "overdue": row["overdue"]}

    return {
        "counts": {
            "overdue": overdue,
            "due_soon": due_soon,
            "on_track": on_track,
            "no_due": no_due,
            "total": usages.count(),
        },
        "workload": owner_map,
    }
