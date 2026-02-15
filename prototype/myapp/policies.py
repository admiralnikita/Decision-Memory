from dataclasses import dataclass


@dataclass(frozen=True)
class RolePolicy:
    owner_only: bool = False


def _is_owner(membership) -> bool:
    return bool(membership and membership.role == "OWNER")


def can_invite_member(membership) -> bool:
    return _is_owner(membership)


def can_update_team_settings(membership) -> bool:
    return _is_owner(membership)


def can_create_share_link(membership) -> bool:
    return _is_owner(membership)


def can_update_usage_sensitive(membership) -> bool:
    return _is_owner(membership)


def can_manage_events(membership) -> bool:
    return _is_owner(membership)


def can_view_history(membership) -> bool:
    return membership is not None


def can_view_reports(membership) -> bool:
    return _is_owner(membership)


def can_manage_billing(membership) -> bool:
    return _is_owner(membership)
