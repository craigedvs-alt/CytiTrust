from django.db.models import Q
from rest_framework import generics

from accounts.permissions import IsAuditorOrSuperAdmin
from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogListView(generics.ListAPIView):
    permission_classes = [IsAuditorOrSuperAdmin]
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        qs = AuditLog.objects.all().order_by('-created_at')
        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(action__icontains=search)
                | Q(actor_email__icontains=search)
                | Q(target_type__icontains=search)
                | Q(target_id__icontains=search)
            )
        action_filter = self.request.query_params.get('action', '').strip()
        if action_filter:
            qs = qs.filter(action__icontains=action_filter)
        target_type = self.request.query_params.get('target_type', '').strip()
        if target_type:
            qs = qs.filter(target_type__iexact=target_type)
        date_from = self.request.query_params.get('date_from', '').strip()
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        date_to = self.request.query_params.get('date_to', '').strip()
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)
        return qs
