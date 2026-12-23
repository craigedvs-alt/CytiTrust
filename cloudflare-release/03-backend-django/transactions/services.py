from decimal import Decimal, InvalidOperation
from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from accounts.models import UserRole
from audit.services import record_audit_log
from banking.models import AccountStatus, BankAccount
from banking.services import get_account_balance, get_system_clearing_account
from notifications.models import NotificationCategory
from notifications.services import create_notification, notify_role_users
from .models import EntryType, LedgerEntry, Transaction, TransactionStatus, TransactionType


def normalize_amount(raw_amount) -> Decimal:
    try:
        dec = Decimal(str(raw_amount)).quantize(Decimal('0.01'))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError('Invalid monetary amount.')
    if dec <= Decimal('0.00'):
        raise ValidationError('Amount must be greater than zero.')
    return dec


def _lock_accounts(account_a: BankAccount, account_b: BankAccount) -> tuple[BankAccount, BankAccount]:
    ordered_ids = sorted({account_a.id, account_b.id}, key=lambda x: str(x))
    locked = {
        acc.id: acc
        for acc in BankAccount.objects.select_for_update()
        .select_related('customer', 'customer__user')
        .filter(id__in=ordered_ids)
    }
    return locked[account_a.id], locked[account_b.id]


def _validate_customer_account_active(account: BankAccount, label: str = 'Account') -> None:
    if account.status != AccountStatus.ACTIVE:
        raise ValidationError(f'{label} ({account.account_number}) is {account.status}.')
    if not account.is_system_clearing:
        if not account.customer or not account.customer.is_active:
            raise ValidationError(f'{label} owner profile is inactive.')


def _check_idempotency(idempotency_key: str | None, user) -> Transaction | None:
    if not idempotency_key:
        return None
    existing = Transaction.objects.filter(idempotency_key=idempotency_key).first()
    if existing is None:
        return None
    if existing.initiated_by_id != user.id:
        raise ValidationError('Idempotency key belongs to a different initiator.')
    return existing


@transaction.atomic
def initiate_admin_credit(
    *,
    initiator,
    target_account: BankAccount,
    amount,
    reason: str,
    internal_note: str = '',
    idempotency_key: str | None = None,
) -> Transaction:
    if initiator.role not in {UserRole.OPERATIONS_ADMIN, UserRole.SUPER_ADMIN}:
        raise PermissionDenied('Only Operations Administrator or Super Administrator can initiate credits.')

    existing = _check_idempotency(idempotency_key, initiator)
    if existing is not None:
        return existing

    clean_amount = normalize_amount(amount)
    if clean_amount > settings.ADMIN_SINGLE_ADJUSTMENT_LIMIT:
        raise ValidationError(
            f'Credit exceeds maximum single adjustment limit of {settings.ADMIN_SINGLE_ADJUSTMENT_LIMIT}.'
        )
    clean_reason = (reason or '').strip()
    if not clean_reason:
        raise ValidationError('A clear reason is required for administrative credit.')

    if target_account.is_system_clearing:
        raise ValidationError('Cannot credit a system clearing account directly.')

    clearing = get_system_clearing_account(target_account.currency)
    locked_clearing, locked_target = _lock_accounts(clearing, target_account)
    _validate_customer_account_active(locked_target, 'Destination account')

    tx = Transaction.objects.create(
        idempotency_key=idempotency_key or None,
        transaction_type=TransactionType.ADMIN_CREDIT,
        source_account=locked_clearing,
        destination_account=locked_target,
        amount=clean_amount,
        currency=locked_target.currency,
        reason=clean_reason,
        internal_note=(internal_note or '').strip(),
        status=TransactionStatus.PENDING,
        initiated_by=initiator,
    )

    record_audit_log(
        actor=initiator,
        action='transaction.admin_credit.initiated',
        target_type='Transaction',
        target_id=str(tx.id),
        metadata={
            'reference': tx.reference,
            'account_number': locked_target.account_number,
            'amount': f'{clean_amount:.2f}',
            'currency': tx.currency,
        },
    )
    notify_role_users(
        roles=[UserRole.TRANSACTION_APPROVER],
        category=NotificationCategory.TRANSACTION_PENDING,
        title=f'Approval Required: Credit {tx.currency} {clean_amount:.2f}',
        message=f'Administrative credit {tx.reference} for account {locked_target.account_number} awaits approval.',
        related_reference=tx.reference,
        exclude_user_id=initiator.id,
    )
    return tx


@transaction.atomic
def initiate_admin_debit(
    *,
    initiator,
    target_account: BankAccount,
    amount,
    reason: str,
    internal_note: str = '',
    idempotency_key: str | None = None,
) -> Transaction:
    if initiator.role not in {UserRole.OPERATIONS_ADMIN, UserRole.SUPER_ADMIN}:
        raise PermissionDenied('Only Operations Administrator or Super Administrator can initiate debits.')

    existing = _check_idempotency(idempotency_key, initiator)
    if existing is not None:
        return existing

    clean_amount = normalize_amount(amount)
    if clean_amount > settings.ADMIN_SINGLE_ADJUSTMENT_LIMIT:
        raise ValidationError(
            f'Debit exceeds maximum single adjustment limit of {settings.ADMIN_SINGLE_ADJUSTMENT_LIMIT}.'
        )
    clean_reason = (reason or '').strip()
    if not clean_reason:
        raise ValidationError('A clear reason is required for administrative debit.')

    if target_account.is_system_clearing:
        raise ValidationError('Cannot debit a system clearing account directly.')

    clearing = get_system_clearing_account(target_account.currency)
    locked_target, locked_clearing = _lock_accounts(target_account, clearing)
    _validate_customer_account_active(locked_target, 'Target account')

    current_balance = get_account_balance(locked_target)
    if current_balance < clean_amount:
        raise ValidationError(
            f'Insufficient balance ({current_balance:.2f} {locked_target.currency}) for requested debit of {clean_amount:.2f} {locked_target.currency}.'
        )

    tx = Transaction.objects.create(
        idempotency_key=idempotency_key or None,
        transaction_type=TransactionType.ADMIN_DEBIT,
        source_account=locked_target,
        destination_account=locked_clearing,
        amount=clean_amount,
        currency=locked_target.currency,
        reason=clean_reason,
        internal_note=(internal_note or '').strip(),
        status=TransactionStatus.PENDING,
        initiated_by=initiator,
    )

    record_audit_log(
        actor=initiator,
        action='transaction.admin_debit.initiated',
        target_type='Transaction',
        target_id=str(tx.id),
        metadata={
            'reference': tx.reference,
            'account_number': locked_target.account_number,
            'amount': f'{clean_amount:.2f}',
            'currency': tx.currency,
        },
    )
    notify_role_users(
        roles=[UserRole.TRANSACTION_APPROVER],
        category=NotificationCategory.TRANSACTION_PENDING,
        title=f'Approval Required: Debit {tx.currency} {clean_amount:.2f}',
        message=f'Administrative debit {tx.reference} on account {locked_target.account_number} awaits approval.',
        related_reference=tx.reference,
        exclude_user_id=initiator.id,
    )
    return tx


@transaction.atomic
def initiate_customer_transfer(
    *,
    initiator,
    source_account: BankAccount,
    destination_account: BankAccount,
    amount,
    reason: str,
    idempotency_key: str | None = None,
) -> Transaction:
    if not source_account.customer or source_account.customer.user_id != initiator.id:
        raise PermissionDenied('You may only initiate transfers from your own accounts.')

    existing = _check_idempotency(idempotency_key, initiator)
    if existing is not None:
        return existing

    clean_amount = normalize_amount(amount)
    clean_reason = (reason or '').strip()
    if not clean_reason:
        raise ValidationError('A transfer description is required.')

    if source_account.id == destination_account.id:
        raise ValidationError('Source and destination accounts must be different.')
    if source_account.is_system_clearing or destination_account.is_system_clearing:
        raise ValidationError('Transfers cannot involve system clearing accounts.')

    locked_source, locked_dest = _lock_accounts(source_account, destination_account)
    _validate_customer_account_active(locked_source, 'Source account')
    _validate_customer_account_active(locked_dest, 'Destination account')

    if locked_source.currency != locked_dest.currency:
        raise ValidationError(
            f'Currency mismatch: cannot transfer from {locked_source.currency} to {locked_dest.currency} without FX settlement.'
        )

    current_balance = get_account_balance(locked_source)
    if current_balance < clean_amount:
        raise ValidationError(
            f'Insufficient funds in {locked_source.account_number} ({current_balance:.2f} {locked_source.currency}).'
        )

    today = timezone.now().date()
    daily_total = (
        Transaction.objects.filter(
            source_account=locked_source,
            transaction_type=TransactionType.CUSTOMER_TRANSFER,
            created_at__date=today,
            status__in=[TransactionStatus.PENDING, TransactionStatus.APPROVED, TransactionStatus.POSTED],
        ).aggregate(total=Sum('amount'))['total']
        or Decimal('0.00')
    )
    if daily_total + clean_amount > settings.CUSTOMER_TRANSFER_DAILY_LIMIT:
        raise ValidationError(
            f'Transfer exceeds daily customer transfer limit of {settings.CUSTOMER_TRANSFER_DAILY_LIMIT:.2f} {locked_source.currency}.'
        )

    tx = Transaction.objects.create(
        idempotency_key=idempotency_key or None,
        transaction_type=TransactionType.CUSTOMER_TRANSFER,
        source_account=locked_source,
        destination_account=locked_dest,
        amount=clean_amount,
        currency=locked_source.currency,
        reason=clean_reason,
        internal_note='',
        status=TransactionStatus.PENDING,
        initiated_by=initiator,
    )

    record_audit_log(
        actor=initiator,
        action='transaction.customer_transfer.initiated',
        target_type='Transaction',
        target_id=str(tx.id),
        metadata={
            'reference': tx.reference,
            'source': locked_source.account_number,
            'destination': locked_dest.account_number,
            'amount': f'{clean_amount:.2f}',
            'currency': tx.currency,
        },
    )
    create_notification(
        recipient=initiator,
        category=NotificationCategory.TRANSACTION_PENDING,
        title=f'Transfer Queued ({tx.reference})',
        message=f'Your {tx.currency} {clean_amount:.2f} transfer to {locked_dest.account_number} is pending approval.',
        related_reference=tx.reference,
    )
    notify_role_users(
        roles=[UserRole.TRANSACTION_APPROVER],
        category=NotificationCategory.TRANSACTION_PENDING,
        title=f'Transfer Awaiting Approval ({tx.reference})',
        message=f'Customer transfer of {tx.currency} {clean_amount:.2f} from {locked_source.account_number} to {locked_dest.account_number} awaits approval.',
        related_reference=tx.reference,
        exclude_user_id=initiator.id,
    )
    return tx


def _post_double_entry_ledger(tx: Transaction, locked_source: BankAccount, locked_dest: BankAccount) -> None:
    source_balance_before = get_account_balance(locked_source)
    dest_balance_before = get_account_balance(locked_dest)

    if not locked_source.is_system_clearing and source_balance_before < tx.amount:
        raise ValidationError(
            f'Insufficient funds on {locked_source.account_number} at settlement ({source_balance_before:.2f} {tx.currency}).'
        )

    source_balance_after = (source_balance_before - tx.amount).quantize(Decimal('0.01'))
    dest_balance_after = (dest_balance_before + tx.amount).quantize(Decimal('0.01'))

    LedgerEntry.objects.create(
        transaction=tx,
        account=locked_source,
        entry_type=EntryType.DEBIT,
        amount=tx.amount,
        currency=tx.currency,
        balance_after=source_balance_after,
    )
    LedgerEntry.objects.create(
        transaction=tx,
        account=locked_dest,
        entry_type=EntryType.CREDIT,
        amount=tx.amount,
        currency=tx.currency,
        balance_after=dest_balance_after,
    )


@transaction.atomic
def approve_transaction(*, approver, tx_id, decision_note: str = '') -> Transaction:
    if approver.role != UserRole.TRANSACTION_APPROVER:
        raise PermissionDenied('Only a Transaction Approver may approve pending transactions.')

    tx = Transaction.objects.select_for_update().select_related(
        'source_account',
        'destination_account',
        'source_account__customer',
        'source_account__customer__user',
        'destination_account__customer',
        'destination_account__customer__user',
    ).get(id=tx_id)

    if tx.status != TransactionStatus.PENDING:
        raise ValidationError(f'Transaction {tx.reference} is already {tx.status}.')

    if tx.initiated_by_id == approver.id:
        raise PermissionDenied('Maker-checker violation: initiator cannot approve their own transaction.')

    locked_source, locked_dest = _lock_accounts(tx.source_account, tx.destination_account)

    try:
        if not locked_source.is_system_clearing:
            _validate_customer_account_active(locked_source, 'Source account')
        if not locked_dest.is_system_clearing:
            _validate_customer_account_active(locked_dest, 'Destination account')
        _post_double_entry_ledger(tx, locked_source, locked_dest)
    except ValidationError as exc:
        tx.status = TransactionStatus.FAILED
        tx.approved_by = approver
        tx.decision_note = (decision_note or '').strip()
        tx.failure_reason = str(exc.message if hasattr(exc, 'message') else exc)
        tx.decided_at = timezone.now()
        tx.save(
            update_fields=[
                'status',
                'approved_by',
                'decision_note',
                'failure_reason',
                'decided_at',
            ]
        )
        record_audit_log(
            actor=approver,
            action='transaction.settlement_failed',
            target_type='Transaction',
            target_id=str(tx.id),
            metadata={'reference': tx.reference, 'reason': tx.failure_reason},
        )
        return tx

    now = timezone.now()
    tx.status = TransactionStatus.POSTED
    tx.approved_by = approver
    tx.decision_note = (decision_note or '').strip()
    tx.decided_at = now
    tx.posted_at = now
    tx.save(
        update_fields=[
            'status',
            'approved_by',
            'decision_note',
            'decided_at',
            'posted_at',
        ]
    )

    record_audit_log(
        actor=approver,
        action='transaction.approved_and_posted',
        target_type='Transaction',
        target_id=str(tx.id),
        metadata={
            'reference': tx.reference,
            'type': tx.transaction_type,
            'amount': f'{tx.amount:.2f}',
            'currency': tx.currency,
        },
    )

    if locked_source.customer:
        create_notification(
            recipient=locked_source.customer.user,
            category=NotificationCategory.TRANSACTION_POSTED,
            title=f'Debit Posted ({tx.currency} {tx.amount:.2f})',
            message=f'{tx.reference}: {tx.currency} {tx.amount:.2f} debited from {locked_source.account_number}.',
            related_reference=tx.reference,
        )
    if locked_dest.customer:
        create_notification(
            recipient=locked_dest.customer.user,
            category=NotificationCategory.TRANSACTION_POSTED,
            title=f'Credit Posted ({tx.currency} {tx.amount:.2f})',
            message=f'{tx.reference}: {tx.currency} {tx.amount:.2f} credited to {locked_dest.account_number}.',
            related_reference=tx.reference,
        )
    return tx


@transaction.atomic
def reject_transaction(*, approver, tx_id, decision_note: str) -> Transaction:
    if approver.role != UserRole.TRANSACTION_APPROVER:
        raise PermissionDenied('Only a Transaction Approver may reject pending transactions.')

    clean_note = (decision_note or '').strip()
    if not clean_note:
        raise ValidationError('A rejection reason is required.')

    tx = Transaction.objects.select_for_update().select_related(
        'source_account__customer__user',
        'destination_account__customer__user',
    ).get(id=tx_id)

    if tx.status != TransactionStatus.PENDING:
        raise ValidationError(f'Transaction {tx.reference} is already {tx.status}.')

    if tx.initiated_by_id == approver.id:
        raise PermissionDenied('Maker-checker violation: initiator cannot reject their own transaction.')

    tx.status = TransactionStatus.REJECTED
    tx.approved_by = approver
    tx.decision_note = clean_note
    tx.decided_at = timezone.now()
    tx.save(update_fields=['status', 'approved_by', 'decision_note', 'decided_at'])

    record_audit_log(
        actor=approver,
        action='transaction.rejected',
        target_type='Transaction',
        target_id=str(tx.id),
        metadata={'reference': tx.reference, 'decision_note': clean_note},
    )

    notified_user_ids = set()
    for account in (tx.source_account, tx.destination_account):
        if account.customer and account.customer.user_id not in notified_user_ids:
            notified_user_ids.add(account.customer.user_id)
            create_notification(
                recipient=account.customer.user,
                category=NotificationCategory.TRANSACTION_REJECTED,
                title=f'Transaction Rejected ({tx.reference})',
                message=f'Transaction {tx.reference} ({tx.currency} {tx.amount:.2f}) was declined: {clean_note}',
                related_reference=tx.reference,
            )
    return tx


@transaction.atomic
def reverse_posted_transaction(*, actor, tx_id, reason: str) -> Transaction:
    if actor.role not in {UserRole.OPERATIONS_ADMIN, UserRole.SUPER_ADMIN}:
        raise PermissionDenied('Only Operations Administrator or Super Administrator can reverse posted transactions.')

    clean_reason = (reason or '').strip()
    if not clean_reason:
        raise ValidationError('A reversal reason is required.')

    original = Transaction.objects.select_for_update().get(id=tx_id)
    if original.status != TransactionStatus.POSTED:
        raise ValidationError('Only posted transactions can be reversed.')
    if original.transaction_type == TransactionType.REVERSAL:
        raise ValidationError('Reversal transactions cannot be reversed.')
    if hasattr(original, 'reversal_entry'):
        raise ValidationError('This transaction has already been reversed.')

    # Reverse flows from original.destination_account back to original.source_account
    rev_source, rev_dest = _lock_accounts(original.destination_account, original.source_account)

    if not rev_source.is_system_clearing:
        rev_source_balance = get_account_balance(rev_source)
        if rev_source_balance < original.amount:
            raise ValidationError(
                f'Cannot reverse: {rev_source.account_number} has insufficient balance ({rev_source_balance:.2f} {original.currency}).'
            )

    now = timezone.now()
    reversal = Transaction.objects.create(
        transaction_type=TransactionType.REVERSAL,
        source_account=rev_source,
        destination_account=rev_dest,
        amount=original.amount,
        currency=original.currency,
        reason=f'Reversal of {original.reference}: {clean_reason}',
        internal_note=f'Compensating reversal initiated by {actor.email}',
        status=TransactionStatus.POSTED,
        initiated_by=actor,
        approved_by=actor,
        decision_note=clean_reason,
        reversed_transaction=original,
        decided_at=now,
        posted_at=now,
    )

    _post_double_entry_ledger(reversal, rev_source, rev_dest)

    original.status = TransactionStatus.REVERSED
    original.save(update_fields=['status'])

    record_audit_log(
        actor=actor,
        action='transaction.reversed',
        target_type='Transaction',
        target_id=str(original.id),
        metadata={
            'original_reference': original.reference,
            'reversal_reference': reversal.reference,
            'amount': f'{reversal.amount:.2f}',
            'currency': reversal.currency,
            'reason': clean_reason,
        },
    )

    notified_user_ids = set()
    for account in (rev_source, rev_dest):
        if account.customer and account.customer.user_id not in notified_user_ids:
            notified_user_ids.add(account.customer.user_id)
            create_notification(
                recipient=account.customer.user,
                category=NotificationCategory.TRANSACTION_REVERSED,
                title=f'Transaction Reversed ({original.reference})',
                message=f'Transaction {original.reference} ({original.currency} {original.amount:.2f}) has been reversed via {reversal.reference}.',
                related_reference=reversal.reference,
            )
    return reversal
