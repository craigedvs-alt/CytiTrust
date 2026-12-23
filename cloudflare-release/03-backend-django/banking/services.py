from decimal import Decimal
from django.db import transaction
from django.db.models import Case, DecimalField, F, Sum, Value, When
from django.db.models.functions import Coalesce

from .models import AccountStatus, BankAccount, CurrencyCode

ZERO_DECIMAL = Decimal('0.00')

DEFAULT_ACCOUNT_TITLES = {
    CurrencyCode.USD: 'USD Personal Account',
    CurrencyCode.EUR: 'EUR Multi-Currency Account',
    CurrencyCode.GBP: 'GBP Sterling Account',
}


def get_account_balance(account: BankAccount) -> Decimal:
    """
    Derives authoritative account balance strictly from immutable posted LedgerEntry records.
    """
    from transactions.models import EntryType, LedgerEntry

    agg = LedgerEntry.objects.filter(account=account).aggregate(
        credits=Coalesce(
            Sum(
                Case(
                    When(entry_type=EntryType.CREDIT, then=F('amount')),
                    default=Value(ZERO_DECIMAL),
                    output_field=DecimalField(max_digits=18, decimal_places=2),
                )
            ),
            Value(ZERO_DECIMAL),
        ),
        debits=Coalesce(
            Sum(
                Case(
                    When(entry_type=EntryType.DEBIT, then=F('amount')),
                    default=Value(ZERO_DECIMAL),
                    output_field=DecimalField(max_digits=18, decimal_places=2),
                )
            ),
            Value(ZERO_DECIMAL),
        ),
    )
    return (agg['credits'] - agg['debits']).quantize(Decimal('0.01'))


def get_balances_map(account_ids) -> dict:
    from transactions.models import EntryType, LedgerEntry

    ids = list(account_ids)
    balances = {aid: ZERO_DECIMAL for aid in ids}
    if not ids:
        return balances

    rows = (
        LedgerEntry.objects.filter(account_id__in=ids)
        .values('account_id')
        .annotate(
            credits=Coalesce(
                Sum(
                    Case(
                        When(entry_type=EntryType.CREDIT, then=F('amount')),
                        default=Value(ZERO_DECIMAL),
                        output_field=DecimalField(max_digits=18, decimal_places=2),
                    )
                ),
                Value(ZERO_DECIMAL),
            ),
            debits=Coalesce(
                Sum(
                    Case(
                        When(entry_type=EntryType.DEBIT, then=F('amount')),
                        default=Value(ZERO_DECIMAL),
                        output_field=DecimalField(max_digits=18, decimal_places=2),
                    )
                ),
                Value(ZERO_DECIMAL),
            ),
        )
    )
    for row in rows:
        balances[row['account_id']] = (row['credits'] - row['debits']).quantize(Decimal('0.01'))
    return balances


@transaction.atomic
def ensure_system_clearing_accounts() -> dict[str, BankAccount]:
    accounts = {}
    for code in (CurrencyCode.USD, CurrencyCode.EUR, CurrencyCode.GBP):
        clearing_number = f'CTF-CLR-{code}'
        acc, _ = BankAccount.objects.get_or_create(
            account_number=clearing_number,
            defaults={
                'customer': None,
                'is_system_clearing': True,
                'account_name': f'Cytitrustfund Institutional {code} Clearing',
                'currency': code,
                'status': AccountStatus.ACTIVE,
            },
        )
        accounts[code] = acc
    return accounts


def get_system_clearing_account(currency: str) -> BankAccount:
    clearing_number = f'CTF-CLR-{currency}'
    acc = BankAccount.objects.filter(account_number=clearing_number, is_system_clearing=True).first()
    if acc is None:
        accounts = ensure_system_clearing_accounts()
        acc = accounts[currency]
    return acc
