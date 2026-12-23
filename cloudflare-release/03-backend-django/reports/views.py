import csv
from decimal import Decimal
from django.db.models import Count, Sum
from django.http import HttpResponse
from rest_framework import views

from accounts.models import CustomerProfile
from accounts.permissions import IsStaffMember
from banking.models import AccountStatus, BankAccount, CurrencyCode
from banking.services import get_balances_map
from transactions.models import Transaction, TransactionStatus, TransactionType


def _sanitize_csv_cell(value) -> str:
    text = str(value if value is not None else '')
    if text and text[0] in ('=', '+', '-', '@', '\t', '\r'):
        return f"'{text}"
    return text


class BankingSummaryReportView(views.APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        date_from = request.query_params.get('date_from', '').strip()
        date_to = request.query_params.get('date_to', '').strip()
        currency_filter = request.query_params.get('currency', '').strip().upper()

        total_customers = CustomerProfile.objects.count()
        active_customers = CustomerProfile.objects.filter(is_active=True).count()

        customer_accounts = list(
            BankAccount.objects.filter(is_system_clearing=False).only('id', 'currency', 'status')
        )
        balances_map = get_balances_map([acc.id for acc in customer_accounts])

        currencies_to_report = (
            [currency_filter]
            if currency_filter in CurrencyCode.values
            else [CurrencyCode.USD, CurrencyCode.EUR, CurrencyCode.GBP]
        )

        currency_summaries = []
        for code in currencies_to_report:
            cur_accounts = [a for a in customer_accounts if a.currency == code]
            total_balance = sum(
                (balances_map.get(a.id, Decimal('0.00')) for a in cur_accounts),
                Decimal('0.00'),
            )
            tx_qs = Transaction.objects.filter(currency=code)
            if date_from:
                tx_qs = tx_qs.filter(created_at__date__gte=date_from)
            if date_to:
                tx_qs = tx_qs.filter(created_at__date__lte=date_to)

            posted_qs = tx_qs.filter(status=TransactionStatus.POSTED)
            admin_credits_total = (
                posted_qs.filter(transaction_type=TransactionType.ADMIN_CREDIT).aggregate(
                    s=Sum('amount')
                )['s']
                or Decimal('0.00')
            )
            admin_debits_total = (
                posted_qs.filter(transaction_type=TransactionType.ADMIN_DEBIT).aggregate(
                    s=Sum('amount')
                )['s']
                or Decimal('0.00')
            )
            transfers_total = (
                posted_qs.filter(transaction_type=TransactionType.CUSTOMER_TRANSFER).aggregate(
                    s=Sum('amount')
                )['s']
                or Decimal('0.00')
            )

            currency_summaries.append(
                {
                    'currency': code,
                    'total_accounts': len(cur_accounts),
                    'active_accounts': sum(1 for a in cur_accounts if a.status == AccountStatus.ACTIVE),
                    'frozen_accounts': sum(1 for a in cur_accounts if a.status == AccountStatus.FROZEN),
                    'closed_accounts': sum(1 for a in cur_accounts if a.status == AccountStatus.CLOSED),
                    'total_customer_balance': f'{total_balance:.2f}',
                    'posted_count': posted_qs.count(),
                    'pending_count': tx_qs.filter(status=TransactionStatus.PENDING).count(),
                    'rejected_count': tx_qs.filter(status=TransactionStatus.REJECTED).count(),
                    'posted_admin_credits_volume': f'{admin_credits_total:.2f}',
                    'posted_admin_debits_volume': f'{admin_debits_total:.2f}',
                    'posted_customer_transfers_volume': f'{transfers_total:.2f}',
                }
            )

        tx_base = Transaction.objects.all()
        if date_from:
            tx_base = tx_base.filter(created_at__date__gte=date_from)
        if date_to:
            tx_base = tx_base.filter(created_at__date__lte=date_to)
        if currency_filter in CurrencyCode.values:
            tx_base = tx_base.filter(currency=currency_filter)

        status_counts = {
            row['status']: row['count']
            for row in tx_base.values('status').annotate(count=Count('id'))
        }

        return Response(
            {
                'customers': {
                    'total': total_customers,
                    'active': active_customers,
                    'inactive': total_customers - active_customers,
                },
                'accounts': {
                    'total': len(customer_accounts),
                    'active': sum(1 for a in customer_accounts if a.status == AccountStatus.ACTIVE),
                    'frozen': sum(1 for a in customer_accounts if a.status == AccountStatus.FROZEN),
                    'closed': sum(1 for a in customer_accounts if a.status == AccountStatus.CLOSED),
                },
                'transactions': {
                    'pending': status_counts.get(TransactionStatus.PENDING, 0),
                    'posted': status_counts.get(TransactionStatus.POSTED, 0),
                    'rejected': status_counts.get(TransactionStatus.REJECTED, 0),
                    'failed': status_counts.get(TransactionStatus.FAILED, 0),
                    'reversed': status_counts.get(TransactionStatus.REVERSED, 0),
                },
                'currency_summaries': currency_summaries,
            }
        )


class TransactionsCsvExportView(views.APIView):
    permission_classes = [IsStaffMember]

    def get(self, request):
        qs = Transaction.objects.select_related(
            'source_account',
            'destination_account',
            'initiated_by',
            'approved_by',
        ).order_by('-created_at')

        currency = request.query_params.get('currency', '').strip().upper()
        if currency in CurrencyCode.values:
            qs = qs.filter(currency=currency)

        tx_status = request.query_params.get('status', '').strip().lower()
        if tx_status:
            qs = qs.filter(status=tx_status)

        tx_type = request.query_params.get('type', '').strip().lower()
        if tx_type:
            qs = qs.filter(transaction_type=tx_type)

        date_from = request.query_params.get('date_from', '').strip()
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        date_to = request.query_params.get('date_to', '').strip()
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename="cytitrustfund_transactions_report.csv"'
        writer = csv.writer(response)
        writer.writerow(
            [
                'Reference',
                'Type',
                'Status',
                'Currency',
                'Amount',
                'Source Account',
                'Destination Account',
                'Reason',
                'Initiated By',
                'Approved/Decided By',
                'Decision Note',
                'Created At (UTC)',
                'Posted At (UTC)',
            ]
        )

        for tx in qs[:2000]:
            writer.writerow(
                [
                    _sanitize_csv_cell(tx.reference),
                    _sanitize_csv_cell(tx.get_transaction_type_display()),
                    _sanitize_csv_cell(tx.get_status_display()),
                    _sanitize_csv_cell(tx.currency),
                    f'{tx.amount:.2f}',
                    _sanitize_csv_cell(tx.source_account.account_number),
                    _sanitize_csv_cell(tx.destination_account.account_number),
                    _sanitize_csv_cell(tx.reason),
                    _sanitize_csv_cell(tx.initiated_by.email),
                    _sanitize_csv_cell(tx.approved_by.email if tx.approved_by else ''),
                    _sanitize_csv_cell(tx.decision_note),
                    tx.created_at.isoformat(),
                    tx.posted_at.isoformat() if tx.posted_at else '',
                ]
            )
        return response
