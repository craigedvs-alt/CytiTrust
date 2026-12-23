from rest_framework import serializers
from .models import CustomerProfile, STAFF_ROLES, User, UserRole


class UserSummarySerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    is_bank_staff = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            'id',
            'email',
            'full_name',
            'role',
            'role_display',
            'is_bank_staff',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class CustomerSelfProfileSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source='user.email', read_only=True)
    full_name = serializers.CharField(source='user.full_name', max_length=160)
    role = serializers.CharField(source='user.role', read_only=True)
    role_display = serializers.CharField(source='user.get_role_display', read_only=True)

    class Meta:
        model = CustomerProfile
        fields = [
            'id',
            'customer_number',
            'email',
            'full_name',
            'role',
            'role_display',
            'phone',
            'address',
            'date_of_birth',
            'is_active',
            'registered_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'customer_number',
            'email',
            'role',
            'role_display',
            'is_active',
            'registered_at',
            'updated_at',
        ]

    def update(self, instance, validated_data):
        user_data = validated_data.pop('user', None)
        if user_data and 'full_name' in user_data:
            instance.user.full_name = user_data['full_name'].strip()
            instance.user.save(update_fields=['full_name', 'updated_at'])

        for attr in ('phone', 'address', 'date_of_birth'):
            if attr in validated_data:
                setattr(instance, attr, validated_data[attr])
        instance.save()
        return instance


class AdminCustomerSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source='user.id', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    full_name = serializers.CharField(source='user.full_name', read_only=True)
    role = serializers.CharField(source='user.role', read_only=True)
    accounts_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = CustomerProfile
        fields = [
            'id',
            'user_id',
            'customer_number',
            'email',
            'full_name',
            'role',
            'phone',
            'address',
            'date_of_birth',
            'is_active',
            'staff_notes',
            'accounts_count',
            'registered_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'user_id',
            'customer_number',
            'email',
            'full_name',
            'role',
            'accounts_count',
            'registered_at',
            'updated_at',
        ]


class AdminCustomerCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=160)
    phone = serializers.CharField(max_length=40, required=False, allow_blank=True, default='')
    address = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    staff_notes = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_email(self, value):
        normalized = value.strip().lower()
        if User.objects.filter(email=normalized).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return normalized


class AdminCustomerUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=160, required=False)
    phone = serializers.CharField(max_length=40, required=False, allow_blank=True)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    staff_notes = serializers.CharField(required=False, allow_blank=True)


class StaffMemberSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)

    class Meta:
        model = User
        fields = [
            'id',
            'email',
            'full_name',
            'role',
            'role_display',
            'is_active',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class StaffRoleUpdateSerializer(serializers.Serializer):
    email = serializers.EmailField(required=False)
    full_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=UserRole.choices)

    def validate_role(self, value):
        if value not in UserRole.values:
            raise serializers.ValidationError('Unsupported role.')
        return value


class StaffCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=160)
    role = serializers.ChoiceField(choices=[(r.value, r.label) for r in STAFF_ROLES])

    def validate_email(self, value):
        return value.strip().lower()
