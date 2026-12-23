import django.db.models.deletion
import transactions.models
import uuid
from decimal import Decimal
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        ('banking', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Transaction',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                (
                    'reference',
                    models.CharField(
                        db_index=True,
                        default=transactions.models.generate_tx_reference,
                        max_length=40,
                        unique=True,
                    ),
                ),
                ('idempotency_key', models.CharField(blank=True, max_length=128, null=True, unique=True)),
                (
                    'transaction_type',
                    models.CharField(
                        choices=[
                            ('admin_credit', 'Administrator Credit'),
                            ('admin_debit', 'Administrator Debit'),
                            ('customer_transfer', 'Customer Transfer'),
                            ('reversal', 'Compensating Reversal'),
                        ],
                        db_index=True,
                        max_length=32,
                    ),
                ),
                ('amount', models.DecimalField(decimal_places=2, max_digits=18)),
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
                ('reason', models.CharField(max_length=255)),
                ('internal_note', models.TextField(blank=True, default='')),
                (
                    'status',
                    models.CharField(
                        choices=[
                            ('pending', 'Pending Approval'),
                            ('approved', 'Approved'),
                            ('rejected', 'Rejected'),
                            ('posted', 'Posted'),
                            ('failed', 'Failed'),
                            ('reversed', 'Reversed'),
                        ],
                        db_index=True,
                        default='pending',
                        max_length=16,
                    ),
                ),
                ('decision_note', models.CharField(blank=True, default='', max_length=255)),
                ('failure_reason', models.CharField(blank=True, default='', max_length=255)),
                ('created_at', models.DateTimeField(auto_now_add=True, db_index=True)),
                ('decided_at', models.DateTimeField(blank=True, null=True)),
                ('posted_at', models.DateTimeField(blank=True, null=True)),
                (
                    'approved_by',
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='decided_transactions',
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    'destination_account',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='incoming_transactions',
                        to='banking.bankaccount',
                    ),
                ),
                (
                    'initiated_by',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='initiated_transactions',
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    'reversed_transaction',
                    models.OneToOneField(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='reversal_entry',
                        to='transactions.transaction',
                    ),
                ),
                (
                    'source_account',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='outgoing_transactions',
                        to='banking.bankaccount',
                    ),
                ),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='LedgerEntry',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('entry_type', models.CharField(choices=[('debit', 'Debit'), ('credit', 'Credit')], max_length=8)),
                ('amount', models.DecimalField(decimal_places=2, max_digits=18)),
                (
                    'currency',
                    models.CharField(
                        choices=[
                            ('USD', 'US Dollar (USD)'),
                            ('EUR', 'Euro (EUR)'),
                            ('GBP', 'British Pound (GBP)'),
                        ],
                        max_length=3,
                    ),
                ),
                ('balance_after', models.DecimalField(decimal_places=2, max_digits=18)),
                ('created_at', models.DateTimeField(auto_now_add=True, db_index=True)),
                (
                    'account',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='ledger_entries',
                        to='banking.bankaccount',
                    ),
                ),
                (
                    'transaction',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name='ledger_entries',
                        to='transactions.transaction',
                    ),
                ),
            ],
            options={
                'ordering': ['created_at', 'id'],
            },
        ),
        migrations.AddConstraint(
            model_name='transaction',
            constraint=models.CheckConstraint(
                check=models.Q(('amount__gt', Decimal('0.00'))),
                name='transaction_positive_amount',
            ),
        ),
        migrations.AddConstraint(
            model_name='transaction',
            constraint=models.CheckConstraint(
                check=~models.Q(('source_account', models.F('destination_account'))),
                name='transaction_distinct_accounts',
            ),
        ),
        migrations.AddConstraint(
            model_name='transaction',
            constraint=models.CheckConstraint(
                check=models.Q(('currency__in', ['USD', 'EUR', 'GBP'])),
                name='transaction_supported_currency',
            ),
        ),
        migrations.AddConstraint(
            model_name='ledgerentry',
            constraint=models.CheckConstraint(
                check=models.Q(('amount__gt', Decimal('0.00'))),
                name='ledger_entry_positive_amount',
            ),
        ),
    ]
