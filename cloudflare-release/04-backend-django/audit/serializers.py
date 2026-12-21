from rest_framework import serializers
from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = [
            'id',
            'actor_email',
            'actor_role',
            'action',
            'target_type',
            'target_id',
            'metadata',
            'created_at',
        ]
        read_only_fields = fields
