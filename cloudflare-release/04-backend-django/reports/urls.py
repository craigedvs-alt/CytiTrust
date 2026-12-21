from django.urls import path
from .views import BankingSummaryReportView, TransactionsCsvExportView

urlpatterns = [
    path('summary/', BankingSummaryReportView.as_view(), name='reports-summary'),
    path('export-csv/', TransactionsCsvExportView.as_view(), name='reports-export-csv'),
]
