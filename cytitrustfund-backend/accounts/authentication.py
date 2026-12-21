import os
from functools import lru_cache
import firebase_admin
from firebase_admin import auth as firebase_auth, credentials
from django.conf import settings
from django.db import transaction
from rest_framework import authentication, exceptions

from .models import CustomerProfile, User, UserRole


@lru_cache(maxsize=1)
def get_firebase_app():
    if firebase_admin._apps:
        return firebase_admin.get_app()

    sa_path = settings.FIREBASE_SERVICE_ACCOUNT_PATH
    options = {}
    if settings.FIREBASE_PROJECT_ID:
        options['projectId'] = settings.FIREBASE_PROJECT_ID

    if sa_path and os.path.exists(sa_path):
        cred = credentials.Certificate(sa_path)
        return firebase_admin.initialize_app(cred, options or None)

    # Falls back to GOOGLE_APPLICATION_CREDENTIALS or ADC when running in Cloud environments
    return firebase_admin.initialize_app(options=options or None)


def verify_firebase_id_token(id_token: str) -> dict:
    get_firebase_app()
    return firebase_auth.verify_id_token(id_token, check_revoked=False)


class FirebaseAuthentication(authentication.BaseAuthentication):
    """
    Verifies Firebase Bearer ID tokens via Firebase Admin SDK and maps them to local Django users.
    - Rejects unverified emails.
    - Defaults newly authenticated users strictly to UserRole.CUSTOMER unless explicitly configured
      via BOOTSTRAP_SUPER_ADMIN_EMAIL.
    - Never trusts frontend-submitted roles.
    """

    keyword = 'Bearer'

    def authenticate(self, request):
        auth_header = authentication.get_authorization_header(request).decode('utf-8')
        if not auth_header:
            return None

        parts = auth_header.split()
        if len(parts) != 2 or parts[0] != self.keyword:
            raise exceptions.AuthenticationFailed('Invalid Authorization header format.')

        id_token = parts[1].strip()
        if not id_token:
            raise exceptions.AuthenticationFailed('Empty bearer token.')

        try:
            decoded = verify_firebase_id_token(id_token)
        except Exception as exc:
            raise exceptions.AuthenticationFailed(f'Invalid or expired Firebase ID token: {exc}')

        uid = decoded.get('uid') or decoded.get('sub')
        email = (decoded.get('email') or '').strip().lower()
        email_verified = bool(decoded.get('email_verified', False))
        display_name = (decoded.get('name') or '').strip()

        if not uid or not email:
            raise exceptions.AuthenticationFailed('Firebase token is missing required uid or email claims.')

        if not email_verified:
            raise exceptions.AuthenticationFailed('Verified email is required for banking access.')

        user = self._sync_user(uid=uid, email=email, display_name=display_name)
        if not user.is_active:
            raise exceptions.AuthenticationFailed('This user account is deactivated.')

        return (user, decoded)

    def authenticate_header(self, request):
        return self.keyword

    @transaction.atomic
    def _sync_user(self, *, uid: str, email: str, display_name: str) -> User:
        user = User.objects.filter(firebase_uid=uid).first()
        if user is None:
            user = User.objects.filter(email=email).first()

        bootstrap_email = (settings.BOOTSTRAP_SUPER_ADMIN_EMAIL or '').strip().lower()
        should_bootstrap_admin = bool(bootstrap_email and email == bootstrap_email)

        if user is None:
            initial_role = UserRole.SUPER_ADMIN if should_bootstrap_admin else UserRole.CUSTOMER
            user = User.objects.create_user(
                email=email,
                firebase_uid=uid,
                full_name=display_name or email.split('@')[0],
                role=initial_role,
            )
            if initial_role == UserRole.CUSTOMER:
                CustomerProfile.objects.get_or_create(user=user)
        else:
            changed_fields = []
            if user.firebase_uid != uid:
                user.firebase_uid = uid
                changed_fields.append('firebase_uid')
            if display_name and not user.full_name:
                user.full_name = display_name
                changed_fields.append('full_name')
            # Only elevate if explicitly configured as bootstrap email and no super_admin exists yet
            if (
                should_bootstrap_admin
                and user.role != UserRole.SUPER_ADMIN
                and not User.objects.filter(role=UserRole.SUPER_ADMIN).exists()
            ):
                user.role = UserRole.SUPER_ADMIN
                changed_fields.append('role')
            if changed_fields:
                user.save(update_fields=changed_fields + ['updated_at'])

            if user.role == UserRole.CUSTOMER:
                CustomerProfile.objects.get_or_create(user=user)

        return user
