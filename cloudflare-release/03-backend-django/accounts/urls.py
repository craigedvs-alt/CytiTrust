from django.urls import path
from .views import (
    AdminCustomerDetailView,
    AdminCustomerListCreateView,
    AdminCustomerToggleActiveView,
    AuthMeView,
    CustomerSelfProfileView,
    StaffDirectoryView,
    StaffRoleDetailView,
)

urlpatterns = [
    path('me/', AuthMeView.as_view(), name='auth-me'),
    path('profile/', CustomerSelfProfileView.as_view(), name='customer-self-profile'),
    path('customers/', AdminCustomerListCreateView.as_view(), name='admin-customer-list'),
    path('customers/<uuid:customer_id>/', AdminCustomerDetailView.as_view(), name='admin-customer-detail'),
    path(
        'customers/<uuid:customer_id>/toggle-active/',
        AdminCustomerToggleActiveView.as_view(),
        name='admin-customer-toggle-active',
    ),
    path('staff/', StaffDirectoryView.as_view(), name='staff-directory'),
    path('staff/<uuid:user_id>/role/', StaffRoleDetailView.as_view(), name='staff-role-detail'),
]
