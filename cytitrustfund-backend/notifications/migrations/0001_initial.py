import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Notification',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                (
                    'category',
                    models.CharField(
                        choices=[
                            ('transaction_pending', 'Transaction Pending'),
                            ('transaction_posted', 'Transaction Posted'),
                            ('transaction_rejected', 'Transaction Rejected'),
                            ('transaction_reversed', 'Transaction Reversed'),
                            ('account_status', 'Account Status Change'),
                            ('system', 'System Notice'),
                        ],
                        db_index=True,
                        default='system',
                        max_length=40,
                    ),
                ),
                ('title', models.CharField(max_length=160)),
                ('message', models.TextField()),
                ('related_reference', models.CharField(blank=True, default='', max_length=64)),
                ('is_read', models.BooleanField(db_index=True, default=False)),
                ('read_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True, db_index=True)),
                (
                    'recipient',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name='notifications',
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]
