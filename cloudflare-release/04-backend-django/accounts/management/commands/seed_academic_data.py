from decimal import Decimal
from django.core.management.base import BaseCommand
from django.db import transaction

from accounts.models import CustomerProfile, User, UserRole
from banking.models import AccountStatus, BankAccount, CurrencyCode
from banking.services import ensure_system_clearing_accounts
from transactions.services import (
    approve_transaction,
    initiate_admin_credit,
    initiate_customer_transfer,
)


class Command(BaseCommand):
    help = 'Seeds realistic academic simulation staff, customers, USD/EUR/GBP accounts, and posted ledger entries.'

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_system_clearing_accounts()

        ops_admin, _ = User.objects.get_or_create(
            email='ops.admin@cytitrustfund.sim',
            defaults={'full_name': 'Eleanor Vance', 'role': UserRole.OPERATIONS_ADMIN},
        )
        approver, _ = User.objects.get_or_create(
            email='approver@cytitrustfund.sim',
            defaults={'full_name': 'Marcus Sterling', 'role': UserRole.TRANSACTION_APPROVER},
        )
        User.objects.get_or_create(
            email='auditor@cytitrustfund.sim',
            defaults={'full_name': 'Claire Bennett', 'role': UserRole.AUDITOR},
        )
        User.objects.get_or_create(
            email='support@cytitrustfund.sim',
            defaults={'full_name': 'David Okafor', 'role': UserRole.SUPPORT_OFFICER},
        )

        alice_user, _ = User.objects.get_or_create(
            email='alice.morgan@example.edu',
            defaults={'full_name': 'Alice Morgan', 'role': UserRole.CUSTOMER},
        )
        alice_profile, _ = CustomerProfile.objects.get_or_create(
            user=alice_user,
            defaults={
                'phone': '+44 20 7946 0182',
                'address': '14 Bishopsgate, London EC2N 4BQ',
            },
        )

        bob_user, _ = User.objects.get_or_create(
            email='robert.chen@example.edu',
            defaults={'full_name': 'Robert Chen', 'role': UserRole.CUSTOMER},
        )
        bob_profile, _ = CustomerProfile.objects.get_or_create(
            user=bob_user,
            defaults={
                'phone': '+1 212 555 0149',
                'address': '250 Greenwich Street, New York, NY 10007',
            },
        )

        alice_usd, created_alice_usd = BankAccount.objects.get_or_create(
            customer=alice_profile,
            currency=CurrencyCode.USD,
            defaults={'account_name': 'USD Personal Checking', 'status': AccountStatus.ACTIVE},
        )
        alice_eur, _ = BankAccount.objects.get_or_create(
            customer=alice_profile,
            currency=CurrencyCode.EUR,
            defaults={'account_name': 'EUR Settlement Account', 'status': AccountStatus.ACTIVE},
        )
        alice_gbp, _ = BankAccount.objects.get_or_create(
            customer=alice_profile,
            currency=CurrencyCode.GBP,
            defaults={'account_name': 'GBP Sterling Account', 'status': AccountStatus.ACTIVE},
        )
        bob_usd, _ = BankAccount.objects.get_or_create(
            customer=bob_profile,
            currency=CurrencyCode.USD,
            defaults={'account_name': 'USD Treasury Account', 'status': AccountStatus.ACTIVE},
        )

        if created_alice_usd:
            tx1 = initiate_admin_credit(
                initiator=ops_admin,
                target_account=alice_usd,
                amount=Decimal('18500.00'),
                reason='Academic simulation opening capital credit',
                internal_note='Seeded initial USD deposit',
                idempotency_key='seed-alice-usd-credit',
            )
            approve_transaction(approver=approver, tx_id=tx1.id, decision_note='Verified seed credit')

            tx2 = initiate_admin_credit(
                initiator=ops_admin,
                target_account=alice_eur,
                amount=Decimal('7200.00'),
                reason='Academic simulation EUR funding',
                internal_note='Seeded initial EUR deposit',
                idempotency_key='seed-alice-eur-credit',
            )
            approve_transaction(approver=approver, tx_id=tx2.id, decision_note='Verified seed credit')

            tx3 = initiate_admin_credit(
                initiator=ops_admin,
                target_account=alice_gbp,
                amount=Decimal('5600.00'),
                reason='Academic simulation GBP funding',
                internal_note='Seeded initial GBP deposit',
                idempotency_key='seed-alice-gbp-credit',
            )
            approve_transaction(approver=approver, tx_id=tx3.id, decision_note='Verified seed credit')

            tx4 = initiate_customer_transfer(
                initiator=alice_user,
                source_account=alice_usd,
                destination_account=bob_usd,
                amount=Decimal('1250.00'),
                reason='Academic consulting settlement',
                idempotency_key='seed-alice-to-bob-usd',
            )
            approve_transaction(approver=approver, tx_id=tx4.id, decision_note='Approved sample transfer')

            # Leave one pending transfer for demonstration queue
            initiate_admin_credit(
                initiator=ops_admin,
                target_account=bob_usd,
                amount=Decimal('3000.00'),
                reason='Pending corporate stipend credit for approval demo',
                internal_note='Left pending for maker-checker demo',
                idempotency_key='seed-bob-usd-pending',
            )

        self.stdout.write(
            self.style.SUCCESS(
                f'Academic seed complete. Alice USD: {alice_usd.account_number}, Bob USD: {bob_usd.account_number}'
            )
        )
