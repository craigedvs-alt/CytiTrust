import uuid
from django.conf import settings
from django.db import models


class NotificationCategory(models.TextChoices):
    TRANSACTION_PENDING = 'transaction_pending', 'Transaction Pending'
    TRANSACTION_POSTED = 'transaction_posted', 'Transaction Posted'
    TRANSACTION_REJECTED = 'transaction_rejected', 'Transaction Rejected'
    TRANSACTION_REVERSED = 'transaction_reversed', 'Transaction Reversed'
    ACCOUNT_STATUS = 'account_status', 'Account Status Change'
    SYSTEM = 'system', 'System Notice'


class Notification(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='notifications',
    )
    category = models.CharField(
        max_length=40,
        choices=NotificationCategory.choices,
        default=NotificationCategory.SYSTEM,
        db_index=True,
    )
    title = models.CharField(max_length=160)
    message = models.TextField()
    related_reference = models.CharField(max_length=64, blank=True, default='')
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.recipient.email}: {self.title}'
