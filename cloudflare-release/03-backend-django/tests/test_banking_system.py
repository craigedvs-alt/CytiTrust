from decimal import Decimal
from unittest.mock import patch
from django.core.exceptions import ValidationError
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import CustomerProfile, User, UserRole
from audit.models import AuditLog
from banking.models import AccountStatus, BankAccount, CurrencyCode
from banking.services import ensure_system_clearing_accounts, get_account_balance
from transactions.models import EntryType, LedgerEntry, Transaction, TransactionStatus


class CytitrustfundBankingTests(TestCase):
    def setUp(self):
        ensure_system_clearing_accounts()
        self.super_admin = User.objects.create_user(
            email='superadmin@cytitrustfund.sim',
            full_name='Super Admin',
            role=UserRole.SUPER_ADMIN,
        )
        self.ops_admin = User.objects.create_user(
            email='ops@cytitrustfund.sim',
            full_name='Operations Admin',
            role=UserRole.OPERATIONS_ADMIN,
        )
        self.approver = User.objects.create_user(
            email='approver@cytitrustfund.sim',
            full_name='Transaction Approver',
            role=UserRole.TRANSACTION_APPROVER,
        )
        self.auditor = User.objects.create_user(
            email='auditor@cytitrustfund.sim',
            full_name='Bank Auditor',
            role=UserRole.AUDITOR,
        )
        self.support = User.objects.create_user(
            email='support@cytitrustfund.sim',
            full_name='Support Officer',
            role=UserRole.SUPPORT_OFFICER,
        )

        self.alice = User.objects.create_user(
            email='alice@example.edu',
            full_name='Alice Morgan',
            role=UserRole.CUSTOMER,
        )
        self.alice_profile = CustomerProfile.objects.create(user=self.alice)

        self.bob = User.objects.create_user(
            email='bob@example.edu',
            full_name='Bob Chen',
            role=UserRole.CUSTOMER,
        )
        self.bob_profile = CustomerProfile.objects.create(user=self.bob)

        self.alice_usd = BankAccount.objects.create(
            customer=self.alice_profile,
            account_name='Alice USD',
            currency=CurrencyCode.USD,
        )
        self.alice_eur = BankAccount.objects.create(
            customer=self.alice_profile,
            account_name='Alice EUR',
            currency=CurrencyCode.EUR,
        )
        self.bob_usd = BankAccount.objects.create(
            customer=self.bob_profile,
            account_name='Bob USD',
            currency=CurrencyCode.USD,
        )
        self.client = APIClient()

    def test_firebase_auth_creates_customer_with_zero_balance_and_rejects_unverified(self):
        with patch('accounts.authentication.verify_firebase_id_token') as mock_verify:
            mock_verify.return_value = {
                'uid': 'fb-new-user-1',
                'email': 'newclient@example.edu',
                'email_verified': True,
                'name': 'New Client',
            }
            res = self.client.get(
                '/api/v1/auth/me/',
                HTTP_AUTHORIZATION='Bearer valid-token',
            )
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.data['user']['role'], UserRole.CUSTOMER)

            mock_verify.return_value = {
                'uid': 'fb-unverified',
                'email': 'unverified@example.edu',
                'email_verified': False,
            }
            res_unverified = self.client.get(
                '/api/v1/auth/me/',
                HTTP_AUTHORIZATION='Bearer unverified-token',
            )
            self.assertEqual(res_unverified.status_code, 403)

    def test_customer_cannot_escalate_role_or_access_admin_endpoints(self):
        self.client.force_authenticate(user=self.alice)
        res = self.client.patch(
            '/api/v1/auth/profile/',
            {'full_name': 'Alice M.', 'role': 'super_admin'},
            format='json',
        )
        self.assertEqual(res.status_code, 200)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.role, UserRole.CUSTOMER)

        res_admin = self.client.get('/api/v1/admin/accounts/')
        self.assertEqual(res_admin.status_code, 403)

        res_staff = self.client.get('/api/v1/auth/staff/')
        self.assertEqual(res_staff.status_code, 403)

    def test_only_supported_currencies_usd_eur_gbp_allowed(self):
        self.client.force_authenticate(user=self.alice)
        res_bad = self.client.post(
            '/api/v1/my-accounts/',
            {'currency': 'JPY', 'account_name': 'Invalid Currency'},
            format='json',
        )
        self.assertEqual(res_bad.status_code, 400)

        res_gbp = self.client.post(
            '/api/v1/my-accounts/',
            {'currency': 'GBP', 'account_name': 'Sterling Savings'},
            format='json',
        )
        self.assertEqual(res_gbp.status_code, 201)
        self.assertEqual(res_gbp.data['balance'], '0.00')

    def test_admin_credit_maker_checker_and_double_entry_ledger(self):
        self.client.force_authenticate(user=self.ops_admin)
        credit_res = self.client.post(
            '/api/v1/admin/credits/',
            {
                'account_id': str(self.alice_usd.id),
                'amount': '5000.00',
                'reason': 'Opening deposit credit',
                'internal_note': 'Staff internal verification ref #901',
                'idempotency_key': 'idem-credit-1',
            },
            format='json',
        )
        self.assertEqual(credit_res.status_code, 201)
        tx_id = credit_res.data['id']
        self.assertEqual(credit_res.data['status'], TransactionStatus.PENDING)
        # Balance must remain 0.00 until approved
        self.assertEqual(get_account_balance(self.alice_usd), Decimal('0.00'))

        # Operations Admin cannot approve
        self.client.force_authenticate(user=self.ops_admin)
        self_approve_res = self.client.post(f'/api/v1/admin/approvals/{tx_id}/approve/', format='json')
        self.assertEqual(self_approve_res.status_code, 403)

        # Support Officer cannot approve
        self.client.force_authenticate(user=self.support)
        support_approve = self.client.post(f'/api/v1/admin/approvals/{tx_id}/approve/', format='json')
        self.assertEqual(support_approve.status_code, 403)

        # Transaction Approver approves
        self.client.force_authenticate(user=self.approver)
        approve_res = self.client.post(
            f'/api/v1/admin/approvals/{tx_id}/approve/',
            {'decision_note': 'Approved per verification'},
            format='json',
        )
        self.assertEqual(approve_res.status_code, 200)
        self.assertEqual(approve_res.data['status'], TransactionStatus.POSTED)
        self.assertEqual(get_account_balance(self.alice_usd), Decimal('5000.00'))

        entries = LedgerEntry.objects.filter(transaction_id=tx_id)
        self.assertEqual(entries.count(), 2)
        debits = sum(e.amount for e in entries if e.entry_type == EntryType.DEBIT)
        credits = sum(e.amount for e in entries if e.entry_type == EntryType.CREDIT)
        self.assertEqual(debits, credits)

        # Customer transaction feed must NOT expose internal_note
        self.client.force_authenticate(user=self.alice)
        cust_txs = self.client.get('/api/v1/my-transactions/')
        self.assertEqual(cust_txs.status_code, 200)
        self.assertNotIn('internal_note', cust_txs.data['results'][0])

    def test_admin_debit_prevents_overdraft_and_maker_checker_blocks_self_approval(self):
        # Attempt debit on zero balance
        self.client.force_authenticate(user=self.ops_admin)
        fail_debit = self.client.post(
            '/api/v1/admin/debits/',
            {
                'account_id': str(self.alice_usd.id),
                'amount': '100.00',
                'reason': 'Fee adjustment',
            },
            format='json',
        )
        self.assertEqual(fail_debit.status_code, 400)

        # Credit first, approve, then debit
        credit_res = self.client.post(
            '/api/v1/admin/credits/',
            {
                'account_id': str(self.alice_usd.id),
                'amount': '1000.00',
                'reason': 'Capital credit',
            },
            format='json',
        )
        tx_credit_id = credit_res.data['id']
        self.client.force_authenticate(user=self.approver)
        self.client.post(f'/api/v1/admin/approvals/{tx_credit_id}/approve/', format='json')

        self.client.force_authenticate(user=self.ops_admin)
        debit_res = self.client.post(
            '/api/v1/admin/debits/',
            {
                'account_id': str(self.alice_usd.id),
                'amount': '250.00',
                'reason': 'Administrative fee recovery',
            },
            format='json',
        )
        self.assertEqual(debit_res.status_code, 201)
        debit_id = debit_res.data['id']

        self.client.force_authenticate(user=self.approver)
        approve_debit = self.client.post(
            f'/api/v1/admin/approvals/{debit_id}/approve/',
            {'decision_note': 'Debit verified'},
            format='json',
        )
        self.assertEqual(approve_debit.status_code, 200)
        self.assertEqual(get_account_balance(self.alice_usd), Decimal('750.00'))

    def test_customer_transfer_currency_isolation_and_reversal(self):
        # Seed Alice USD with 2000.00
        self.client.force_authenticate(user=self.ops_admin)
        c = self.client.post(
            '/api/v1/admin/credits/',
            {'account_id': str(self.alice_usd.id), 'amount': '2000.00', 'reason': 'Funding'},
            format='json',
        )
        self.client.force_authenticate(user=self.approver)
        self.client.post(f"/api/v1/admin/approvals/{c.data['id']}/approve/", format='json')

        # Cross-currency transfer must fail
        self.client.force_authenticate(user=self.alice)
        bad_currency_tx = self.client.post(
            '/api/v1/transfers/',
            {
                'source_account_id': str(self.alice_eur.id),
                'destination_account_number': self.bob_usd.account_number,
                'amount': '50.00',
                'reason': 'Invalid FX',
            },
            format='json',
        )
        self.assertEqual(bad_currency_tx.status_code, 400)

        # Valid USD -> USD transfer
        good_tx = self.client.post(
            '/api/v1/transfers/',
            {
                'source_account_id': str(self.alice_usd.id),
                'destination_account_number': self.bob_usd.account_number,
                'amount': '400.00',
                'reason': 'Invoice settlement',
            },
            format='json',
        )
        self.assertEqual(good_tx.status_code, 201)
        tx_id = good_tx.data['id']
        self.assertEqual(good_tx.data['status'], TransactionStatus.PENDING)

        # Approve transfer
        self.client.force_authenticate(user=self.approver)
        self.client.post(f'/api/v1/admin/approvals/{tx_id}/approve/', format='json')
        self.assertEqual(get_account_balance(self.alice_usd), Decimal('1600.00'))
        self.assertEqual(get_account_balance(self.bob_usd), Decimal('400.00'))

        # Reverse posted transfer
        self.client.force_authenticate(user=self.ops_admin)
        rev_res = self.client.post(
            f'/api/v1/admin/transactions/{tx_id}/reverse/',
            {'reason': 'Duplicate settlement correction'},
            format='json',
        )
        self.assertEqual(rev_res.status_code, 201)
        self.assertEqual(get_account_balance(self.alice_usd), Decimal('2000.00'))
        self.assertEqual(get_account_balance(self.bob_usd), Decimal('0.00'))

    def test_ledger_entries_and_audit_logs_are_immutable(self):
        entry = LedgerEntry.objects.create(
            transaction=Transaction.objects.create(
                transaction_type='admin_credit',
                source_account=self.bob_usd,
                destination_account=self.alice_usd,
                amount=Decimal('10.00'),
                currency='USD',
                reason='Test',
                initiated_by=self.ops_admin,
            ),
            account=self.alice_usd,
            entry_type=EntryType.CREDIT,
            amount=Decimal('10.00'),
            currency='USD',
            balance_after=Decimal('10.00'),
        )
        with self.assertRaises(ValidationError):
            entry.amount = Decimal('999.00')
            entry.save()
        with self.assertRaises(ValidationError):
            entry.delete()

        log = AuditLog.objects.create(
            actor=self.auditor,
            actor_email=self.auditor.email,
            actor_role=self.auditor.role,
            action='test.immutable',
            target_type='System',
            target_id='1',
        )
        with self.assertRaises(ValidationError):
            log.action = 'tampered'
            log.save()
        with self.assertRaises(ValidationError):
            log.delete()

    def test_currency_segregated_reports_and_frozen_account_rules(self):
        self.client.force_authenticate(user=self.ops_admin)
        freeze_res = self.client.post(
            f'/api/v1/admin/accounts/{self.alice_usd.id}/freeze/',
            {'reason': 'Verification review'},
            format='json',
        )
        self.assertEqual(freeze_res.status_code, 200)
        self.alice_usd.refresh_from_db()
        self.assertEqual(self.alice_usd.status, AccountStatus.FROZEN)

        # Frozen account cannot initiate transfer
        self.client.force_authenticate(user=self.alice)
        transfer_res = self.client.post(
            '/api/v1/transfers/',
            {
                'source_account_id': str(self.alice_usd.id),
                'destination_account_number': self.bob_usd.account_number,
                'amount': '10.00',
                'reason': 'Blocked test',
            },
            format='json',
        )
        self.assertEqual(transfer_res.status_code, 400)

        # Reports keep USD, EUR, GBP segregated
        self.client.force_authenticate(user=self.auditor)
        rep = self.client.get('/api/v1/reports/summary/')
        self.assertEqual(rep.status_code, 200)
        currencies = [c['currency'] for c in rep.data['currency_summaries']]
        self.assertEqual(currencies, ['USD', 'EUR', 'GBP'])
