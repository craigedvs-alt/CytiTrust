from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    return JsonResponse(
        {
            'status': 'ok',
            'service': 'Cytitrustfund Bank Plc API',
            'simulation': True,
        }
    )


urlpatterns = [
    path('django-admin/', admin.site.urls),
    path('api/v1/health/', health_check, name='api-health'),
    path('api/v1/auth/', include('accounts.urls')),
    path('api/v1/', include('banking.urls')),
    path('api/v1/', include('transactions.urls')),
    path('api/v1/', include('audit.urls')),
    path('api/v1/', include('notifications.urls')),
    path('api/v1/reports/', include('reports.urls')),
]
