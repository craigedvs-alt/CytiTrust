from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from accounts.models import User, UserRole
from audit.services import record_audit_log
from banking.services import ensure_system_clearing_accounts


class Command(BaseCommand):
    help = 'Provisions the initial Client Super Administrator and system clearing accounts.'

    def add_arguments(self, parser):
        parser.add_argument('--email', type=str, help='Super Administrator email address')
        parser.add_argument('--name', type=str, default='Client Super Administrator')

    def handle(self, *args, **options):
        email = (options.get('email') or settings.BOOTSTRAP_SUPER_ADMIN_EMAIL or '').strip().lower()
        if not email:
            raise CommandError(
                'Provide --email or set BOOTSTRAP_SUPER_ADMIN_EMAIL in environment.'
            )

        name = (options.get('name') or settings.BOOTSTRAP_SUPER_ADMIN_NAME or 'Client Super Administrator').strip()

        ensure_system_clearing_accounts()
        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                'full_name': name,
                'role': UserRole.SUPER_ADMIN,
                'is_active': True,
            },
        )
        if not created:
            user.role = UserRole.SUPER_ADMIN
            if name and not user.full_name:
                user.full_name = name
            user.is_active = True
            user.save()

        record_audit_log(
            actor=user,
            action='staff.bootstrap_super_admin',
            target_type='User',
            target_id=str(user.id),
            metadata={'email': user.email, 'created': created},
        )
        self.stdout.write(
            self.style.SUCCESS(
                f'Client Super Administrator ready: {user.email} (created={created}).'
            )
        )
