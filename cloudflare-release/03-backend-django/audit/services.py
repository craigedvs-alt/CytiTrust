from .models import AuditLog


def record_audit_log(
    *,
    actor,
    action: str,
    target_type: str,
    target_id: str,
    metadata: dict | None = None,
) -> AuditLog:
    actor_email = getattr(actor, 'email', '') if actor else 'system'
    actor_role = getattr(actor, 'role', '') if actor else 'system'
    return AuditLog.objects.create(
        actor=actor if getattr(actor, 'pk', None) else None,
        actor_email=actor_email,
        actor_role=actor_role,
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        metadata=metadata or {},
    )
