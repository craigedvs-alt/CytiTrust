from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status, views
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from audit.services import record_audit_log
from .models import CustomerProfile, STAFF_ROLES, User, UserRole
from .permissions import IsOperationsOrSuperAdmin, IsStaffMember, IsSuperAdmin
from .serializers import (
    AdminCustomerCreateSerializer,
    AdminCustomerSerializer,
    AdminCustomerUpdateSerializer,
    CustomerSelfProfileSerializer,
    StaffCreateSerializer,
    StaffMemberSerializer,
    StaffRoleUpdateSerializer,
    UserSummarySerializer,
)


class AuthMeView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        profile_data = None
        if hasattr(user, 'customer_profile'):
            profile_data = CustomerSelfProfileSerializer(user.customer_profile).data
        return Response(
            {
                'user': UserSummarySerializer(user).data,
                'customer_profile': profile_data,
            }
        )


class CustomerSelfProfileView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile, _ = CustomerProfile.objects.get_or_create(user=request.user)
        return Response(CustomerSelfProfileSerializer(profile).data)

    def patch(self, request):
        profile, _ = CustomerProfile.objects.get_or_create(user=request.user)
        serializer = CustomerSelfProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        record_audit_log(
            actor=request.user,
            action='customer.profile.self_updated',
            target_type='CustomerProfile',
            target_id=str(profile.id),
            metadata={'customer_number': profile.customer_number},
        )
        return Response(serializer.data)


class AdminCustomerListCreateView(generics.ListCreateAPIView):
    serializer_class = AdminCustomerSerializer

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsOperationsOrSuperAdmin()]
        return [IsStaffMember()]

    def get_queryset(self):
        qs = (
            CustomerProfile.objects.select_related('user')
            .annotate(accounts_count=Count('bank_accounts'))
            .order_by('-registered_at')
        )
        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(customer_number__icontains=search)
                | Q(user__full_name__icontains=search)
                | Q(user__email__icontains=search)
                | Q(phone__icontains=search)
            )
        active_filter = self.request.query_params.get('is_active')
        if active_filter in ('true', 'false'):
            qs = qs.filter(is_active=(active_filter == 'true'))
        return qs

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = AdminCustomerCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        user = User.objects.create_user(
            email=data['email'],
            full_name=data['full_name'].strip(),
            role=UserRole.CUSTOMER,
        )
        profile = CustomerProfile.objects.create(
            user=user,
            phone=data.get('phone', ''),
            address=data.get('address', ''),
            date_of_birth=data.get('date_of_birth'),
            staff_notes=data.get('staff_notes', ''),
        )
        record_audit_log(
            actor=request.user,
            action='customer.created',
            target_type='CustomerProfile',
            target_id=str(profile.id),
            metadata={
                'customer_number': profile.customer_number,
                'email': user.email,
            },
        )
        return Response(
            AdminCustomerSerializer(profile).data,
            status=status.HTTP_201_CREATED,
        )


class AdminCustomerDetailView(views.APIView):
    def get_permissions(self):
        if self.request.method in ('PATCH', 'PUT'):
            return [IsOperationsOrSuperAdmin()]
        return [IsStaffMember()]

    def get(self, request, customer_id):
        profile = get_object_or_404(
            CustomerProfile.objects.select_related('user').annotate(
                accounts_count=Count('bank_accounts')
            ),
            id=customer_id,
        )
        return Response(AdminCustomerSerializer(profile).data)

    @transaction.atomic
    def patch(self, request, customer_id):
        profile = get_object_or_404(CustomerProfile.objects.select_related('user'), id=customer_id)
        serializer = AdminCustomerUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if 'full_name' in data:
            profile.user.full_name = data['full_name'].strip()
            profile.user.save(update_fields=['full_name', 'updated_at'])

        for field in ('phone', 'address', 'date_of_birth', 'staff_notes'):
            if field in data:
                setattr(profile, field, data[field])
        profile.save()

        record_audit_log(
            actor=request.user,
            action='customer.updated',
            target_type='CustomerProfile',
            target_id=str(profile.id),
            metadata={'customer_number': profile.customer_number},
        )
        return Response(AdminCustomerSerializer(profile).data)


class AdminCustomerToggleActiveView(views.APIView):
    permission_classes = [IsOperationsOrSuperAdmin]

    @transaction.atomic
    def post(self, request, customer_id):
        profile = get_object_or_404(CustomerProfile.objects.select_related('user'), id=customer_id)
        target_state = request.data.get('is_active')
        if isinstance(target_state, bool):
            profile.is_active = target_state
        else:
            profile.is_active = not profile.is_active
        profile.save(update_fields=['is_active', 'updated_at'])

        # Deactivate/reactivate user login access without deleting financial records
        profile.user.is_active = profile.is_active
        profile.user.save(update_fields=['is_active', 'updated_at'])

        record_audit_log(
            actor=request.user,
            action='customer.status_changed',
            target_type='CustomerProfile',
            target_id=str(profile.id),
            metadata={
                'customer_number': profile.customer_number,
                'is_active': profile.is_active,
            },
        )
        return Response(AdminCustomerSerializer(profile).data)


class StaffDirectoryView(views.APIView):
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        role_filter = request.query_params.get('role')
        qs = User.objects.all().order_by('role', 'email')
        if role_filter:
            qs = qs.filter(role=role_filter)
        elif request.query_params.get('include_customers') != 'true':
            qs = qs.filter(role__in=[r.value for r in STAFF_ROLES])
        return Response(StaffMemberSerializer(qs, many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = StaffCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']
        full_name = serializer.validated_data['full_name'].strip()
        role = serializer.validated_data['role']

        user = User.objects.filter(email=email).first()
        if user is None:
            user = User.objects.create_user(
                email=email,
                full_name=full_name,
                role=role,
            )
        else:
            if user.id == request.user.id and role != UserRole.SUPER_ADMIN:
                return Response(
                    {'detail': 'A Super Administrator cannot demote their own active session.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            previous_role = user.role
            user.full_name = full_name or user.full_name
            user.role = role
            user.save()
            record_audit_log(
                actor=request.user,
                action='staff.role_updated',
                target_type='User',
                target_id=str(user.id),
                metadata={'email': user.email, 'from_role': previous_role, 'to_role': role},
            )
            return Response(StaffMemberSerializer(user).data)

        record_audit_log(
            actor=request.user,
            action='staff.provisioned',
            target_type='User',
            target_id=str(user.id),
            metadata={'email': user.email, 'role': role},
        )
        return Response(StaffMemberSerializer(user).data, status=status.HTTP_201_CREATED)


class StaffRoleDetailView(views.APIView):
    permission_classes = [IsSuperAdmin]

    @transaction.atomic
    def patch(self, request, user_id):
        target = get_object_or_404(User, id=user_id)
        serializer = StaffRoleUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        new_role = serializer.validated_data.get('role', target.role)

        if target.id == request.user.id and new_role != UserRole.SUPER_ADMIN:
            return Response(
                {'detail': 'You cannot remove your own Client Super Administrator role.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            target.role == UserRole.SUPER_ADMIN
            and new_role != UserRole.SUPER_ADMIN
            and User.objects.filter(role=UserRole.SUPER_ADMIN, is_active=True).count() <= 1
        ):
            return Response(
                {'detail': 'At least one active Client Super Administrator must remain.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        old_role = target.role
        target.role = new_role
        if 'full_name' in serializer.validated_data:
            target.full_name = serializer.validated_data['full_name'].strip()
        target.save()

        if new_role == UserRole.CUSTOMER:
            CustomerProfile.objects.get_or_create(user=target)

        record_audit_log(
            actor=request.user,
            action='staff.role_changed',
            target_type='User',
            target_id=str(target.id),
            metadata={'email': target.email, 'from_role': old_role, 'to_role': new_role},
        )
        return Response(StaffMemberSerializer(target).data)
