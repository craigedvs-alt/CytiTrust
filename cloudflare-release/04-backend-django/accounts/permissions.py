from rest_framework.permissions import BasePermission
from .models import STAFF_ROLES, UserRole


class HasBankRole(BasePermission):
    """
    Base permission checking authenticated user holds one of `allowed_roles`.
    """

    allowed_roles: set[str] = set()

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or not user.is_active:
            return False
        roles = getattr(view, 'allowed_roles', self.allowed_roles)
        return user.role in roles


class IsStaffMember(BasePermission):
    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role in STAFF_ROLES
        )


class IsSuperAdmin(BasePermission):
    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role == UserRole.SUPER_ADMIN
        )


class IsOperationsOrSuperAdmin(BasePermission):
    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role in {UserRole.OPERATIONS_ADMIN, UserRole.SUPER_ADMIN}
        )


class IsTransactionApprover(BasePermission):
    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role == UserRole.TRANSACTION_APPROVER
        )


class IsAuditorOrSuperAdmin(BasePermission):
    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role in {UserRole.AUDITOR, UserRole.OPERATIONS_ADMIN, UserRole.SUPER_ADMIN}
        )


class IsCustomerRole(BasePermission):
    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role == UserRole.CUSTOMER
        )
