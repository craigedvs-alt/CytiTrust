from django.core.exceptions import PermissionDenied as DjangoPermissionDenied, ValidationError as DjangoValidationError
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status, views
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.models import CustomerProfile
from accounts.permissions import IsOperationsOrSuperAdmin, IsStaffMember, IsTransactionApprover
from banking.models import BankAccount
from .models import Transaction, TransactionStatus
from .serializers import (
    AdminCreditDebitInputSerializer,
    AdminTransactionSerializer,
    ApprovalDecisionSerializer,
    CustomerTransactionSerializer,
    CustomerTransferInputSerializer,
    ReversalInputSerializer,
)
from .services import (
    approve_transaction,
    initiate_admin_credit,
    initiate_admin_debit,
    initiate_customer_transfer,
    reject_transaction,
    reverse_posted_transaction,
)


def _handle_service_error(exc: Exception) -> Response:
    if isinstance(exc, DjangoPermissionDenied):
        return Response({'detail': str(exc)}, status=status.HTTP_403_FORBIDDEN)
    if isinstance(exc, DjangoValidationError):
        msg = exc.message if hasattr(exc, 'message') else '; '.join(exc.messages)
        return Response({'detail': msg}, status=status.HTTP_400_BAD_REQUEST)
    raise exc


class CustomerTransactionListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CustomerTransactionSerializer

    def _get_owned_account_ids(self):
        profile, _ = CustomerProfile.objects.get_or_create(user=self.request.user)
        return set(
            BankAccount.objects.filter(customer=profile, is_system_clearing=False).values_list(
                'id', flat=True
            )
        )

    def get_queryset(self):
        owned_ids = self._get_owned_account_ids()
        qs = (
            Transaction.objects.filter(
                Q(source_account_id__in=owned_ids) | Q(destination_account_id__in=owned_ids)
            )
            .select_related(
                'source_account',
                'source_account__customer',
                'source_account__customer__user',
                'destination_account',
                'destination_account__customer',
                'destination_account__customer__user',
            )
            .prefetch_related('ledger_entries')
            .order_by('-created_at')
        )

        account_id = self.request.query_params.get('account_id', '').strip()
        if account_id:
            qs = qs.filter(Q(source_account_id=account_id) | Q(destination_account_id=account_id))

        currency = self.request.query_params.get('currency', '').strip().upper()
        if currency:
            qs = qs.filter(currency=currency)

        tx_status = self.request.query_params.get('status', '').strip().lower()
        if tx_status:
            qs = qs.filter(status=tx_status)

        tx_type = self.request.query_params.get('type', '').strip().lower()
        if tx_type:
            qs = qs.filter(transaction_type=tx_type)

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(reference__icontains=search)
                | Q(reason__icontains=search)
                | Q(source_account__account_number__icontains=search)
                | Q(destination_account__account_number__icontains=search)
            )

        date_from = self.request.query_params.get('date_from', '').strip()
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        date_to = self.request.query_params.get('date_to', '').strip()
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        return qs

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['owned_account_ids'] = self._get_owned_account_ids()
        return ctx


class CustomerTransferCreateView(views.APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = 'financial_write'

    def post(self, request):
        serializer = CustomerTransferInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        source = get_object_or_404(
            BankAccount.objects.select_related('customer', 'customer__user'),
            id=data['source_account_id'],
            is_system_clearing=False,
        )
        dest = BankAccount.objects.select_related('customer', 'customer__user').filter(
            account_number=data['destination_account_number'].strip(),
            is_system_clearing=False,
        ).first()
        if dest is None:
            return Response(
                {'detail': 'Destination account number was not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            tx = initiate_customer_transfer(
                initiator=request.user,
                source_account=source,
                destination_account=dest,
                amount=data['amount'],
                reason=data['reason'],
                idempotency_key=data.get('idempotency_key') or None,
            )
        except (DjangoPermissionDenied, DjangoValidationError) as exc:
            return _handle_service_error(exc)

        owned_ids = set(
            BankAccount.objects.filter(customer__user=request.user, is_system_clearing=False).values_list(
                'id', flat=True
            )
        )
        return Response(
            CustomerTransactionSerializer(tx, context={'owned_account_ids': owned_ids}).data,
            status=status.HTTP_201_CREATED,
        )


class AdminTransactionListView(generics.ListAPIView):
    permission_classes = [IsStaffMember]
    serializer_class = AdminTransactionSerializer

    def get_queryset(self):
        qs = (
            Transaction.objects.select_related(
                'source_account',
                'source_account__customer',
                'source_account__customer__user',
                'destination_account',
                'destination_account__customer',
                'destination_account__customer__user',
                'initiated_by',
                'approved_by',
            )
            .prefetch_related('ledger_entries', 'ledger_entries__account')
            .order_by('-created_at')
        )

        tx_type = self.request.query_params.get('type', '').strip().lower()
        if tx_type:
            qs = qs.filter(transaction_type=tx_type)

        tx_status = self.request.query_params.get('status', '').strip().lower()
        if tx_status:
            qs = qs.filter(status=tx_status)

        currency = self.request.query_params.get('currency', '').strip().upper()
        if currency:
            qs = qs.filter(currency=currency)

        account_id = self.request.query_params.get('account_id', '').strip()
        if account_id:
            qs = qs.filter(Q(source_account_id=account_id) | Q(destination_account_id=account_id))

        customer_id = self.request.query_params.get('customer_id', '').strip()
        if customer_id:
            qs = qs.filter(
                Q(source_account__customer_id=customer_id)
                | Q(destination_account__customer_id=customer_id)
            )

        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(reference__icontains=search)
                | Q(reason__icontains=search)
                | Q(source_account__account_number__icontains=search)
                | Q(destination_account__account_number__icontains=search)
                | Q(source_account__customer__user__full_name__icontains=search)
                | Q(destination_account__customer__user__full_name__icontains=search)
                | Q(source_account__customer__customer_number__icontains=search)
                | Q(destination_account__customer__customer_number__icontains=search)
            )

        date_from = self.request.query_params.get('date_from', '').strip()
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        date_to = self.request.query_params.get('date_to', '').strip()
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)

        return qs


class AdminTransactionDetailView(views.APIView):
    permission_classes = [IsStaffMember]

    def get(self, request, tx_id):
        tx = get_object_or_404(
            Transaction.objects.select_related(
                'source_account',
                'source_account__customer',
                'source_account__customer__user',
                'destination_account',
                'destination_account__customer',
                'destination_account__customer__user',
                'initiated_by',
                'approved_by',
            ).prefetch_related('ledger_entries', 'ledger_entries__account'),
            id=tx_id,
        )
        return Response(AdminTransactionSerializer(tx).data)


class AdminCreditCreateView(views.APIView):
    permission_classes = [IsOperationsOrSuperAdmin]
    throttle_scope = 'financial_write'

    def post(self, request):
        serializer = AdminCreditDebitInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        account = get_object_or_404(BankAccount, id=data['account_id'], is_system_clearing=False)
        try:
            tx = initiate_admin_credit(
                initiator=request.user,
                target_account=account,
                amount=data['amount'],
                reason=data['reason'],
                internal_note=data.get('internal_note', ''),
                idempotency_key=data.get('idempotency_key') or None,
            )
        except (DjangoPermissionDenied, DjangoValidationError) as exc:
            return _handle_service_error(exc)

        return Response(AdminTransactionSerializer(tx).data, status=status.HTTP_201_CREATED)


class AdminDebitCreateView(views.APIView):
    permission_classes = [IsOperationsOrSuperAdmin]
    throttle_scope = 'financial_write'

    def post(self, request):
        serializer = AdminCreditDebitInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        account = get_object_or_404(BankAccount, id=data['account_id'], is_system_clearing=False)
        try:
            tx = initiate_admin_debit(
                initiator=request.user,
                target_account=account,
                amount=data['amount'],
                reason=data['reason'],
                internal_note=data.get('internal_note', ''),
                idempotency_key=data.get('idempotency_key') or None,
            )
        except (DjangoPermissionDenied, DjangoValidationError) as exc:
            return _handle_service_error(exc)

        return Response(AdminTransactionSerializer(tx).data, status=status.HTTP_201_CREATED)


class AdminApprovalQueueView(generics.ListAPIView):
    permission_classes = [IsStaffMember]
    serializer_class = AdminTransactionSerializer

    def get_queryset(self):
        return (
            Transaction.objects.filter(status=TransactionStatus.PENDING)
            .select_related(
                'source_account',
                'source_account__customer',
                'source_account__customer__user',
                'destination_account',
                'destination_account__customer',
                'destination_account__customer__user',
                'initiated_by',
            )
            .order_by('created_at')
        )


class AdminApproveTransactionView(views.APIView):
    permission_classes = [IsTransactionApprover]
    throttle_scope = 'financial_write'

    def post(self, request, tx_id):
        serializer = ApprovalDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            tx = approve_transaction(
                approver=request.user,
                tx_id=tx_id,
                decision_note=serializer.validated_data.get('decision_note', ''),
            )
        except Transaction.DoesNotExist:
            return Response({'detail': 'Transaction not found.'}, status=status.HTTP_404_NOT_FOUND)
        except (DjangoPermissionDenied, DjangoValidationError) as exc:
            return _handle_service_error(exc)

        return Response(AdminTransactionSerializer(tx).data)


class AdminRejectTransactionView(views.APIView):
    permission_classes = [IsTransactionApprover]
    throttle_scope = 'financial_write'

    def post(self, request, tx_id):
        serializer = ApprovalDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            tx = reject_transaction(
                approver=request.user,
                tx_id=tx_id,
                decision_note=serializer.validated_data.get('decision_note', ''),
            )
        except Transaction.DoesNotExist:
            return Response({'detail': 'Transaction not found.'}, status=status.HTTP_404_NOT_FOUND)
        except (DjangoPermissionDenied, DjangoValidationError) as exc:
            return _handle_service_error(exc)

        return Response(AdminTransactionSerializer(tx).data)


class AdminReverseTransactionView(views.APIView):
    permission_classes = [IsOperationsOrSuperAdmin]
    throttle_scope = 'financial_write'

    def post(self, request, tx_id):
        serializer = ReversalInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            reversal = reverse_posted_transaction(
                actor=request.user,
                tx_id=tx_id,
                reason=serializer.validated_data['reason'],
            )
        except Transaction.DoesNotExist:
            return Response({'detail': 'Transaction not found.'}, status=status.HTTP_404_NOT_FOUND)
        except (DjangoPermissionDenied, DjangoValidationError) as exc:
            return _handle_service_error(exc)

        return Response(AdminTransactionSerializer(reversal).data, status=status.HTTP_201_CREATED)
