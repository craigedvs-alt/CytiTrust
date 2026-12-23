import secrets
import uuid
from decimal import Decimal
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from banking.models import BankAccount, CurrencyCode


class TransactionType(models.TextChoices):
    ADMIN_CREDIT = 'admin_credit', 'Administrator Credit'
    ADMIN_DEBIT = 'admin_debit', 'Administrator Debit'
    CUSTOMER_TRANSFER = 'customer_transfer', 'Customer Transfer'
    REVERSAL = 'reversal', 'Compensating Reversal'


class TransactionStatus(models.TextChoices):
    PENDING = 'pending', 'Pending Approval'
    APPROVED = 'approved', 'Approved'
    REJECTED = 'rejected', 'Rejected'
    POSTED = 'posted', 'Posted'
    FAILED = 'failed', 'Failed'
    REVERSED = 'reversed', 'Reversed'


class EntryType(models.TextChoices):
    DEBIT = 'debit', 'Debit'
    CREDIT = 'credit', 'Credit'


def generate_tx_reference() -> str:
    stamp = timezone.now().strftime('%Y%m%d')
    suffix = secrets.token_hex(4).upper()
    return f'CTF-TX-{stamp}-{suffix}'


class Transaction(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reference = models.CharField(
        max_length=40,
        unique=True,
        default=generate_tx_reference,
        db_index=True,
    )
    idempotency_key = models.CharField(max_length=128, unique=True, null=True, blank=True)
    transaction_type = models.CharField(
        max_length=32,
        choices=TransactionType.choices,
        db_index=True,
    )
    source_account = models.ForeignKey(
        BankAccount,
        on_delete=models.PROTECT,
        related_name='outgoing_transactions',
    )
    destination_account = models.ForeignKey(
        BankAccount,
        on_delete=models.PROTECT,
        related_name='incoming_transactions',
    )
    amount = models.DecimalField(max_digits=18, decimal_places=2)
    currency = models.CharField(max_length=3, choices=CurrencyCode.choices, db_index=True)
    reason = models.CharField(max_length=255)
    internal_note = models.TextField(blank=True, default='')
    status = models.CharField(
        max_length=16,
        choices=TransactionStatus.choices,
        default=TransactionStatus.PENDING,
        db_index=True,
    )
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='initiated_transactions',
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='decided_transactions',
    )
    decision_note = models.CharField(max_length=255, blank=True, default='')
    failure_reason = models.CharField(max_length=255, blank=True, default='')
    reversed_transaction = models.OneToOneField(
        'self',
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='reversal_entry',
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    posted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.CheckConstraint(
                check=models.Q(amount__gt=Decimal('0.00')),
                name='transaction_positive_amount',
            ),
            models.CheckConstraint(
                check=~models.Q(source_account=models.F('destination_account')),
                name='transaction_distinct_accounts',
            ),
            models.CheckConstraint(
                check=models.Q(currency__in=['USD', 'EUR', 'GBP']),
                name='transaction_supported_currency',
            ),
        ]

    def __str__(self):
        return f'{self.reference} | {self.transaction_type} | {self.amount} {self.currency} | {self.status}'


class LedgerEntry(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    transaction = models.ForeignKey(
        Transaction,
        on_delete=models.PROTECT,
        related_name='ledger_entries',
    )
    account = models.ForeignKey(
        BankAccount,
        on_delete=models.PROTECT,
        related_name='ledger_entries',
    )
    entry_type = models.CharField(max_length=8, choices=EntryType.choices)
    amount = models.DecimalField(max_digits=18, decimal_places=2)
    currency = models.CharField(max_length=3, choices=CurrencyCode.choices)
    balance_after = models.DecimalField(max_digits=18, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['created_at', 'id']
        constraints = [
            models.CheckConstraint(
                check=models.Q(amount__gt=Decimal('0.00')),
                name='ledger_entry_positive_amount',
            ),
        ]

    def __str__(self):
        return f'{self.transaction.reference} | {self.entry_type} | {self.account.account_number} | {self.amount} {self.currency}'

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValidationError('Ledger entries are immutable and cannot be modified.')
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError('Ledger entries are immutable and cannot be deleted.')
