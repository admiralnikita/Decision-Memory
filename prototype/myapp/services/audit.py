from django.db import transaction

from myapp.models import AuditLog


def log_event(*, team, actor, action, object_type, object_id=None, payload=None):
    data = payload or {}
    with transaction.atomic():
        AuditLog.objects.create(
            team=team,
            actor=actor,
            action=action,
            object_type=object_type,
            object_id=object_id,
            payload=data,
        )
