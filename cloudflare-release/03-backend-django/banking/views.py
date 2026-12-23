from decimal import Decimal
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, views
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.models import CustomerProfile
from accounts.permissions import IsOperationsOrSuperAdmin, IsStaffMember
from audit.services import record_audit_log
from notifications.models import NotificationCategory
from notifications.services import create_notification
from .models import AccountStatus, BankAccount
from .serializers import (
    AccountFreezeSerializer,
    AdminBankAccountCreateSerializer,
    BankAccountSerializer,
    CustomerBankAccountCreateSerializer,
    DestinationAccountLookupSerializer,
)
from .services import DEFAULT_ACCOUNT_TITLES, get_account_balance, get_balances_map


class CustomerMyAccountListCreateView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile, _ = CustomerProfile.objects.get_or_create(user=request.user)
        accounts = list(
            BankAccount.objects.filter(customer=profile, is_system_clearing=False)
            .select_related('customer', 'customer__user')
            .order_by('currency', '-opened_at')
        )
        balances_map = get_balances_map([a.id for a in accounts])
        serializer = BankAccountSerializer(accounts, many=True, context={'balances_map': balances_map})
        return Response(serializer.data)

    @transaction.atomic
    def post(self, request):
        profile, _ = CustomerProfile.objects.get_or_create(user=request.user)
        if not profile.is_active:
            return Response(
                {'detail': 'Inactive customer profiles cannot open new accounts.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = CustomerBankAccountCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        currency = serializer.validated_data['currency']
        account_name = (serializer.validated_data.get('account_name') or '').strip()
        if not account_name:
            account_name = DEFAULT_ACCOUNT_TITLES.get(currency, f'{currency} Account')

        account = BankAccount.objects.create(
            customer=profile,
            is_system_clearing=False,
            account_name=account_name,
            currency=currency,
            status=AccountStatus.ACTIVE,
        )
        record_audit_log(
            actor=request.user,
            action='account.opened.self',
            target_type='BankAccount',
            target_id=str(account.id),
            metadata={
                'account_number': account.account_number,
                'currency': account.currency,
                'customer_number': profile.customer_number,
            },
        )
        return Response(BankAccountSerializer(account).data, status=status.HTTP_201_CREATED)


class CustomerDestinationAccountLookupView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        account_number = request.query_params.get('account_number', '').strip()
        if not account_number:
            return Response(
                {'detail': 'account_number query parameter is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        account = BankAccount.objects.filter(
            account_number=account_number,
            is_system_clearing=False,
        ).select_related('customer', 'customer__user').first()

        if account is None:
            return Response(
                {'detail': 'Destination account not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if account.status != AccountStatus.ACTIVE:
            return Response(
                {'detail': f'Destination account is currently {account.status}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not account.customer or not account.customer.is_active:
            return Response(
                {'detail': 'Destination customer profile is inactive.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(DestinationAccountLookupSerializer(account).data)


class AdminBankAccountListCreateView(views.APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsOperationsOrSuperAdmin()]
        return [IsStaffMember()]

    def get(self, request):
        qs = BankAccount.objects.select_related('customer', 'customer__user').order_by('-opened_at')
        if request.query_params.get('include_system') != 'true':
            qs = qs.filter(is_system_clearing=False)

        currency = request.query_params.get('currency', '').strip().upper()
        if currency:
            qs = qs.filter(currency=currency)

        account_status = request.query_params.get('status', '').strip().lower()
        if account_status:
            qs = qs.filter(status=account_status)

        customer_id = request.query_params.get('customer_id', '').strip()
        if customer_id:
            qs = qs.filter(customer_id=customer_id)

        search = request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(account_number__icontains=search)
                | Q(account_name__icontains=search)
                | Q(customer__customer_number__icontains=search)
                | Q(customer__user__full_name__icontains=search)
                | Q(customer__user__email__icontains=search)
            )

        accounts = list(qs[:200])
        balances_map = get_balances_map([a.id for a in accounts])
        return Response(
            BankAccountSerializer(accounts, many=True, context={'balances_map': balances_map}).data
        )

    @transaction.atomic
    def post(self, request):
        serializer = AdminBankAccountCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        customer = get_object_or_404(
            CustomerProfile.objects.select_related('user'),
            id=serializer.validated_data['customer_id'],
        )
        if not customer.is_active:
            return Response(
                {'detail': 'Cannot open an account for an inactive customer profile.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        currency = serializer.validated_data['currency']
        account_name = (serializer.validated_data.get('account_name') or '').strip()
        if not account_name:
            account_name = DEFAULT_ACCOUNT_TITLES.get(currency, f'{currency} Account')

        account = BankAccount.objects.create(
            customer=customer,
            is_system_clearing=False,
            account_name=account_name,
            currency=currency,
            status=AccountStatus.ACTIVE,
        )
        record_audit_log(
            actor=request.user,
            action='account.opened.admin',
            target_type='BankAccount',
            target_id=str(account.id),
            metadata={
                'account_number': account.account_number,
                'currency': account.currency,
                'customer_number': customer.customer_number,
            },
        )
        create_notification(
            recipient=customer.user,
            category=NotificationCategory.ACCOUNT_STATUS,
            title=f'New {currency} Account Opened',
            message=f'Your {currency} account ({account.account_number}) is now open and active.',
            related_reference=account.account_number,
        )
        return Response(BankAccountSerializer(account).data, status=status.HTTP_201_CREATED)


class AdminBankAccountDetailView(views.APIView):
    permission_classes = [IsStaffMember]

    def get(self, request, account_id):
        account = get_object_or_404(
            BankAccount.objects.select_related('customer', 'customer__user'),
            id=account_id,
        )
        return Response(BankAccountSerializer(account).data)


class AdminBankAccountFreezeView(views.APIView):
    permission_classes = [IsOperationsOrSuperAdmin]

    @transaction.atomic
    def post(self, request, account_id):
        account = get_object_or_404(
            BankAccount.objects.select_related('customer', 'customer__user'),
            id=account_id,
            is_system_clearing=False,
        )
        if account.status == AccountStatus.CLOSED:
            return Response(
                {'detail': 'Closed accounts cannot be frozen.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = AccountFreezeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reason = serializer.validated_data.get('reason', '').strip() or 'Administrative compliance hold'

        account.status = AccountStatus.FROZEN
        account.frozen_reason = reason
        account.save(update_fields=['status', 'frozen_reason', 'updated_at'])

        record_audit_log(
            actor=request.user,
            action='account.frozen',
            target_type='BankAccount',
            target_id=str(account.id),
            metadata={'account_number': account.account_number, 'reason': reason},
        )
        if account.customer:
            create_notification(
                recipient=account.customer.user,
                category=NotificationCategory.ACCOUNT_STATUS,
                title=f'Account {account.account_number} Frozen',
                message=f'Your {account.currency} account has been placed under administrative freeze: {reason}.',
                related_reference=account.account_number,
            )
        return Response(BankAccountSerializer(account).data)


class AdminBankAccountUnfreezeView(views.APIView):
    permission_classes = [IsOperationsOrSuperAdmin]

    @transaction.atomic
    def post(self, request, account_id):
        account = get_object_or_404(
            BankAccount.objects.select_related('customer', 'customer__user'),
            id=account_id,
            is_system_clearing=False,
        )
        if account.status != AccountStatus.FROZEN:
            return Response(
                {'detail': 'Only frozen accounts can be unfrozen.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        account.status = AccountStatus.ACTIVE
        account.frozen_reason = ''
        account.save(update_fields=['status', 'frozen_reason', 'updated_at'])

        record_audit_log(
            actor=request.user,
            action='account.unfrozen',
            target_type='BankAccount',
            target_id=str(account.id),
            metadata={'account_number': account.account_number},
        )
        if account.customer:
            create_notification(
                recipient=account.customer.user,
                category=NotificationCategory.ACCOUNT_STATUS,
                title=f'Account {account.account_number} Unfrozen',
                message=f'Your {account.currency} account ({account.account_number}) is active again.',
                related_reference=account.account_number,
            )
        return Response(BankAccountSerializer(account).data)


class AdminBankAccountCloseView(views.APIView):
    permission_classes = [IsOperationsOrSuperAdmin]

    @transaction.atomic
    def post(self, request, account_id):
        from transactions.models import Transaction, TransactionStatus

        account = get_object_or_404(
            BankAccount.objects.select_for_update().select_related('customer', 'customer__user'),
            id=account_id,
            is_system_clearing=False,
        )
        if account.status == AccountStatus.CLOSED:
            return Response(
                {'detail': 'Account is already closed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        balance = get_account_balance(account)
        if balance != Decimal('0.00'):
            return Response(
                {
                    'detail': f'Account balance must be 0.00 {account.currency} before closing (current balance: {balance:.2f}).'
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        has_pending = Transaction.objects.filter(
            status__in=[TransactionStatus.PENDING, TransactionStatus.APPROVED]
        ).filter(Q(source_account=account) | Q(destination_account=account)).exists()
        if has_pending:
            return Response(
                {'detail': 'Cannot close an account with pending or awaiting-settlement transactions.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        account.status = AccountStatus.CLOSED
        account.closed_at = timezone.now()
        account.save(update_fields=['status', 'closed_at', 'updated_at'])

        record_audit_log(
            actor=request.user,
            action='account.closed',
            target_type='BankAccount',
            target_id=str(account.id),
            metadata={'account_number': account.account_number},
        )
        if account.customer:
            create_notification(
                recipient=account.customer.user,
                category=NotificationCategory.ACCOUNT_STATUS,
                title=f'Account {account.account_number} Closed',
                message=f'Your {account.currency} account ({account.account_number}) has been closed.',
                related_reference=account.account_number,
            )
        return Response(BankAccountSerializer(account).data)
