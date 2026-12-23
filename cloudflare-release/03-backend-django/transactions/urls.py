from django.urls import path
from .views import (
    AdminApprovalQueueView,
    AdminApproveTransactionView,
    AdminCreditCreateView,
    AdminDebitCreateView,
    AdminRejectTransactionView,
    AdminReverseTransactionView,
    AdminTransactionDetailView,
    AdminTransactionListView,
    CustomerTransactionListView,
    CustomerTransferCreateView,
)

urlpatterns = [
    path('my-transactions/', CustomerTransactionListView.as_view(), name='customer-transaction-list'),
    path('transfers/', CustomerTransferCreateView.as_view(), name='customer-transfer-create'),
    path('admin/transactions/', AdminTransactionListView.as_view(), name='admin-transaction-list'),
    path(
        'admin/transactions/<uuid:tx_id>/',
        AdminTransactionDetailView.as_view(),
        name='admin-transaction-detail',
    ),
    path(
        'admin/transactions/<uuid:tx_id>/reverse/',
        AdminReverseTransactionView.as_view(),
        name='admin-transaction-reverse',
    ),
    path('admin/credits/', AdminCreditCreateView.as_view(), name='admin-credit-create'),
    path('admin/debits/', AdminDebitCreateView.as_view(), name='admin-debit-create'),
    path('admin/approvals/', AdminApprovalQueueView.as_view(), name='admin-approval-queue'),
    path(
        'admin/approvals/<uuid:tx_id>/approve/',
        AdminApproveTransactionView.as_view(),
        name='admin-approve-tx',
    ),
    path(
        'admin/approvals/<uuid:tx_id>/reject/',
        AdminRejectTransactionView.as_view(),
        name='admin-reject-tx',
    ),
]
