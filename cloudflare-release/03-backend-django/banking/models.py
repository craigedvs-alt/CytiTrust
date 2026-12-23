import secrets
import uuid
from django.db import models
from django.utils import timezone


class CurrencyCode(models.TextChoices):
    USD = 'USD', 'US Dollar (USD)'
    EUR = 'EUR', 'Euro (EUR)'
    GBP = 'GBP', 'British Pound (GBP)'


class AccountStatus(models.TextChoices):
    ACTIVE = 'active', 'Active'
    FROZEN = 'frozen', 'Frozen'
    CLOSED = 'closed', 'Closed'


CURRENCY_PREFIX = {
    CurrencyCode.USD: '101',
    CurrencyCode.EUR: '202',
    CurrencyCode.GBP: '303',
}


def generate_account_number(currency: str) -> str:
    prefix = CURRENCY_PREFIX.get(currency, '909')
    digits = ''.join(str(secrets.randbelow(10)) for _ in range(9))
    return f'{prefix}{digits}'


class BankAccount(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(
        'accounts.CustomerProfile',
        on_delete=models.PROTECT,
        related_name='bank_accounts',
        null=True,
        blank=True,
    )
    is_system_clearing = models.BooleanField(default=False, db_index=True)
    account_number = models.CharField(max_length=24, unique=True, db_index=True)
    account_name = models.CharField(max_length=160)
    currency = models.CharField(
        max_length=3,
        choices=CurrencyCode.choices,
        db_index=True,
    )
    status = models.CharField(
        max_length=16,
        choices=AccountStatus.choices,
        default=AccountStatus.ACTIVE,
        db_index=True,
    )
    frozen_reason = models.CharField(max_length=255, blank=True, default='')
    opened_at = models.DateTimeField(default=timezone.now)
    closed_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-opened_at']
        constraints = [
            models.CheckConstraint(
                check=models.Q(currency__in=['USD', 'EUR', 'GBP']),
                name='bank_account_supported_currency',
            ),
        ]

    def __str__(self):
        return f'{self.account_number} ({self.currency}) — {self.account_name}'

    def save(self, *args, **kwargs):
        if not self.account_number:
            candidate = generate_account_number(self.currency)
            while BankAccount.objects.filter(account_number=candidate).exists():
                candidate = generate_account_number(self.currency)
            self.account_number = candidate
        super().save(*args, **kwargs)
