from rest_framework import serializers
from .models import BankAccount, CurrencyCode
from .services import get_account_balance


class BankAccountSerializer(serializers.ModelSerializer):
    balance = serializers.SerializerMethodField()
    customer_id = serializers.UUIDField(source='customer.id', read_only=True, allow_null=True)
    customer_number = serializers.CharField(source='customer.customer_number', read_only=True, allow_null=True)
    customer_name = serializers.SerializerMethodField()
    customer_email = serializers.SerializerMethodField()
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = BankAccount
        fields = [
            'id',
            'account_number',
            'account_name',
            'currency',
            'balance',
            'status',
            'status_display',
            'frozen_reason',
            'is_system_clearing',
            'customer_id',
            'customer_number',
            'customer_name',
            'customer_email',
            'opened_at',
            'closed_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_balance(self, obj):
        balances_map = self.context.get('balances_map')
        if balances_map is not None and obj.id in balances_map:
            return f'{balances_map[obj.id]:.2f}'
        return f'{get_account_balance(obj):.2f}'

    def get_customer_name(self, obj):
        if obj.is_system_clearing or not obj.customer:
            return 'Cytitrustfund Clearing'
        return obj.customer.user.full_name or obj.customer.user.email

    def get_customer_email(self, obj):
        if obj.is_system_clearing or not obj.customer:
            return ''
        return obj.customer.user.email


class CustomerBankAccountCreateSerializer(serializers.Serializer):
    currency = serializers.ChoiceField(choices=CurrencyCode.choices)
    account_name = serializers.CharField(max_length=160, required=False, allow_blank=True)


class AdminBankAccountCreateSerializer(serializers.Serializer):
    customer_id = serializers.UUIDField()
    currency = serializers.ChoiceField(choices=CurrencyCode.choices)
    account_name = serializers.CharField(max_length=160, required=False, allow_blank=True)


class AccountFreezeSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')


class DestinationAccountLookupSerializer(serializers.ModelSerializer):
    recipient_name = serializers.SerializerMethodField()

    class Meta:
        model = BankAccount
        fields = [
            'account_number',
            'account_name',
            'currency',
            'status',
            'recipient_name',
        ]

    def get_recipient_name(self, obj):
        if not obj.customer:
            return 'Cytitrustfund Account'
        full = (obj.customer.user.full_name or '').strip()
        if not full:
            return 'Verified Customer'
        parts = full.split()
        if len(parts) == 1:
            return parts[0]
        return f'{parts[0]} {parts[-1][0]}.'
