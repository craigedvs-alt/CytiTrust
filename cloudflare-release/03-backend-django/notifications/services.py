from django.contrib.auth import get_user_model
from .models import Notification, NotificationCategory


def create_notification(
    *,
    recipient,
    category: str,
    title: str,
    message: str,
    related_reference: str = '',
) -> Notification:
    return Notification.objects.create(
        recipient=recipient,
        category=category,
        title=title,
        message=message,
        related_reference=related_reference,
    )


def notify_role_users(
    *,
    roles: list[str],
    category: str,
    title: str,
    message: str,
    related_reference: str = '',
    exclude_user_id=None,
) -> None:
    User = get_user_model()
    qs = User.objects.filter(role__in=roles, is_active=True)
    if exclude_user_id is not None:
        qs = qs.exclude(id=exclude_user_id)
    for recipient in qs:
        Notification.objects.create(
            recipient=recipient,
            category=category,
            title=title,
            message=message,
            related_reference=related_reference,
        )
