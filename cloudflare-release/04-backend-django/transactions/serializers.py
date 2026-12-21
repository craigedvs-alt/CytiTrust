from rest_framework import serializers
from .models import LedgerEntry, Transaction


class LedgerEntrySerializer(serializers.ModelSerializer):
    account_number = serializers.CharField(source='account.account_number', read_only=True)
    account_name = serializers.CharField(source='account.account_name', read_only=True)

    class Meta:
        model = LedgerEntry
        fields = [
            'id',
            'account_id',
            'account_number',
            'account_name',
            'entry_type',
            'amount',
            'currency',
            'balance_after',
            'created_at',
        ]
        read_only_fields = fields


class AdminTransactionSerializer(serializers.ModelSerializer):
    transaction_type_display = serializers.CharField(source='get_transaction_type_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    source_account_number = serializers.CharField(source='source_account.account_number', read_only=True)
    source_account_name = serializers.CharField(source='source_account.account_name', read_only=True)
    source_is_system = serializers.BooleanField(source='source_account.is_system_clearing', read_only=True)
    source_customer_name = serializers.SerializerMethodField()
    destination_account_number = serializers.CharField(source='destination_account.account_number', read_only=True)
    destination_account_name = serializers.CharField(source='destination_account.account_name', read_only=True)
    destination_is_system = serializers.BooleanField(source='destination_account.is_system_clearing', read_only=True)
    destination_customer_name = serializers.SerializerMethodField()
    initiated_by_email = serializers.EmailField(source='initiated_by.email', read_only=True)
    initiated_by_name = serializers.CharField(source='initiated_by.full_name', read_only=True)
    approved_by_email = serializers.EmailField(source='approved_by.email', read_only=True, allow_null=True)
    ledger_entries = LedgerEntrySerializer(many=True, read_only=True)

    class Meta:
        model = Transaction
        fields = [
            'id',
            'reference',
            'transaction_type',
            'transaction_type_display',
            'source_account_id',
            'source_account_number',
            'source_account_name',
            'source_is_system',
            'source_customer_name',
            'destination_account_id',
            'destination_account_number',
            'destination_account_name',
            'destination_is_system',
            'destination_customer_name',
            'amount',
            'currency',
            'reason',
            'internal_note',
            'status',
            'status_display',
            'initiated_by_id',
            'initiated_by_email',
            'initiated_by_name',
            'approved_by_id',
            'approved_by_email',
            'decision_note',
            'failure_reason',
            'reversed_transaction_id',
            'created_at',
            'decided_at',
            'posted_at',
            'ledger_entries',
        ]
        read_only_fields = fields

    def get_source_customer_name(self, obj):
        if obj.source_account.is_system_clearing or not obj.source_account.customer:
            return 'Cytitrustfund Clearing'
        return obj.source_account.customer.user.full_name or obj.source_account.customer.user.email

    def get_destination_customer_name(self, obj):
        if obj.destination_account.is_system_clearing or not obj.destination_account.customer:
            return 'Cytitrustfund Clearing'
        return obj.destination_account.customer.user.full_name or obj.destination_account.customer.user.email


class CustomerTransactionSerializer(serializers.ModelSerializer):
    """
    Customer-safe transaction serializer: strictly omits internal staff notes and internal user IDs.
    """

    transaction_type_display = serializers.CharField(source='get_transaction_type_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    source_account_number = serializers.CharField(source='source_account.account_number', read_only=True)
    destination_account_number = serializers.CharField(source='destination_account.account_number', read_only=True)
    direction = serializers.SerializerMethodField()
    counterparty_label = serializers.SerializerMethodField()
    balance_after = serializers.SerializerMethodField()

    class Meta:
        model = Transaction
        fields = [
            'id',
            'reference',
            'transaction_type',
            'transaction_type_display',
            'direction',
            'source_account_number',
            'destination_account_number',
            'counterparty_label',
            'amount',
            'currency',
            'reason',
            'status',
            'status_display',
            'decision_note',
            'balance_after',
            'created_at',
            'posted_at',
        ]
        read_only_fields = fields

    def _owned_account_ids(self):
        return self.context.get('owned_account_ids', set())

    def get_direction(self, obj):
        owned = self._owned_account_ids()
        in_dest = obj.destination_account_id in owned
        in_src = obj.source_account_id in owned
        if in_dest and not in_src:
            return 'credit'
        if in_src and not in_dest:
            return 'debit'
        if in_dest and in_src:
            return 'internal'
        return 'debit'

    def get_counterparty_label(self, obj):
        direction = self.get_direction(obj)
        other = obj.source_account if direction == 'credit' else obj.destination_account
        if other.is_system_clearing:
            return 'Cytitrustfund Bank Operations'
        if other.customer and other.customer.user.full_name:
            parts = other.customer.user.full_name.split()
            masked = parts[0] if len(parts) == 1 else f'{parts[0]} {parts[-1][0]}.'
            return f'{masked} ({other.account_number})'
        return other.account_number

    def get_balance_after(self, obj):
        owned = self._owned_account_ids()
        for entry in obj.ledger_entries.all():
            if entry.account_id in owned:
                return f'{entry.balance_after:.2f}'
        return None


class AdminCreditDebitInputSerializer(serializers.Serializer):
    account_id = serializers.UUIDField()
    amount = serializers.DecimalField(max_digits=18, decimal_places=2)
    reason = serializers.CharField(max_length=255)
    internal_note = serializers.CharField(required=False, allow_blank=True, default='')
    idempotency_key = serializers.CharField(max_length=128, required=False, allow_blank=True, default='')


class CustomerTransferInputSerializer(serializers.Serializer):
    source_account_id = serializers.UUIDField()
    destination_account_number = serializers.CharField(max_length=24)
    amount = serializers.DecimalField(max_digits=18, decimal_places=2)
    reason = serializers.CharField(max_length=255)
    idempotency_key = serializers.CharField(max_length=128, required=False, allow_blank=True, default='')


class ApprovalDecisionSerializer(serializers.Serializer):
    decision_note = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')


class ReversalInputSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)
