from django.urls import path
from .views import (
    AdminBankAccountCloseView,
    AdminBankAccountDetailView,
    AdminBankAccountFreezeView,
    AdminBankAccountListCreateView,
    AdminBankAccountUnfreezeView,
    CustomerDestinationAccountLookupView,
    CustomerMyAccountListCreateView,
)

urlpatterns = [
    path('my-accounts/', CustomerMyAccountListCreateView.as_view(), name='customer-my-accounts'),
    path(
        'accounts/lookup/',
        CustomerDestinationAccountLookupView.as_view(),
        name='customer-account-lookup',
    ),
    path('admin/accounts/', AdminBankAccountListCreateView.as_view(), name='admin-account-list'),
    path(
        'admin/accounts/<uuid:account_id>/',
        AdminBankAccountDetailView.as_view(),
        name='admin-account-detail',
    ),
    path(
        'admin/accounts/<uuid:account_id>/freeze/',
        AdminBankAccountFreezeView.as_view(),
        name='admin-account-freeze',
    ),
    path(
        'admin/accounts/<uuid:account_id>/unfreeze/',
        AdminBankAccountUnfreezeView.as_view(),
        name='admin-account-unfreeze',
    ),
    path(
        'admin/accounts/<uuid:account_id>/close/',
        AdminBankAccountCloseView.as_view(),
        name='admin-account-close',
    ),
]
