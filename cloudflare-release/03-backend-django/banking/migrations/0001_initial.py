import django.db.models.deletion
import django.utils.timezone
import uuid
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        ('accounts', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='BankAccount',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('is_system_clearing', models.BooleanField(db_index=True, default=False)),
                ('account_number', models.CharField(db_index=True, max_length=24, unique=True)),
                ('account_name', models.CharField(max_length=160)),
                (
                    'currency',
                    models.CharField(
                        choices=[
                            ('USD', 'US Dollar (USD)'),
                            ('EUR', 'Euro (EUR)'),
                            ('GBP', 'British Pound (GBP)'),
                        ],
                        db_index=True,
                        max_length=3,
                    ),
                ),
                (
                    'status',
                    models.CharField(
                        choices=[('active', 'Active'), ('frozen', 'Frozen'), ('closed', 'Closed')],
                        db_index=True,
                        default='active',
                        max_length=16,
                    ),
                ),
                ('frozen_reason', models.CharField(blank=True, default='', max_length=255)),
                ('opened_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('closed_at', models.DateTimeField(blank=True, null=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                (
                    'customer',
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='bank_accounts',
                        to='accounts.customerprofile',
                    ),
                ),
            ],
            options={
                'ordering': ['-opened_at'],
            },
        ),
        migrations.AddConstraint(
            model_name='bankaccount',
            constraint=models.CheckConstraint(
                check=models.Q(('currency__in', ['USD', 'EUR', 'GBP'])),
                name='bank_account_supported_currency',
            ),
        ),
    ]
