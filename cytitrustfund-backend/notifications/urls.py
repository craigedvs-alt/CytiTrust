from django.urls import path
from .views import (
    NotificationListView,
    NotificationMarkAllReadView,
    NotificationMarkReadView,
)

urlpatterns = [
    path('notifications/', NotificationListView.as_view(), name='notification-list'),
    path(
        'notifications/<uuid:notification_id>/read/',
        NotificationMarkReadView.as_view(),
        name='notification-mark-read',
    ),
    path(
        'notifications/read-all/',
        NotificationMarkAllReadView.as_view(),
        name='notification-mark-all-read',
    ),
]
