import uuid
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.utils import timezone


class UserRole(models.TextChoices):
    CUSTOMER = 'customer', 'Customer'
    SUPPORT_OFFICER = 'support_officer', 'Support Officer'
    OPERATIONS_ADMIN = 'operations_admin', 'Operations Administrator'
    TRANSACTION_APPROVER = 'transaction_approver', 'Transaction Approver'
    AUDITOR = 'auditor', 'Auditor'
    SUPER_ADMIN = 'super_admin', 'Client Super Administrator'


STAFF_ROLES = {
    UserRole.SUPPORT_OFFICER,
    UserRole.OPERATIONS_ADMIN,
    UserRole.TRANSACTION_APPROVER,
    UserRole.AUDITOR,
    UserRole.SUPER_ADMIN,
}


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError('An email address is required.')
        normalized_email = self.normalize_email(email).lower()
        username = extra_fields.pop('username', None) or f'ctf_{uuid.uuid4().hex[:12]}'
        user = self.model(username=username, email=normalized_email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra_fields):
        extra_fields.setdefault('role', UserRole.CUSTOMER)
        extra_fields.setdefault('is_staff', extra_fields['role'] in STAFF_ROLES)
        extra_fields.setdefault('is_superuser', False)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault('role', UserRole.SUPER_ADMIN)
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        return self._create_user(email, password, **extra_fields)


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, db_index=True)
    firebase_uid = models.CharField(max_length=128, unique=True, null=True, blank=True, db_index=True)
    full_name = models.CharField(max_length=160, blank=True, default='')
    role = models.CharField(
        max_length=32,
        choices=UserRole.choices,
        default=UserRole.CUSTOMER,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = []

    objects = UserManager()

    class Meta:
        ordering = ['email']

    def __str__(self):
        return f'{self.email} ({self.get_role_display()})'

    @property
    def is_bank_staff(self) -> bool:
        return self.role in STAFF_ROLES

    @property
    def is_customer_role(self) -> bool:
        return self.role == UserRole.CUSTOMER

    def save(self, *args, **kwargs):
        if self.email:
            self.email = self.email.strip().lower()
        if not self.username:
            self.username = f'ctf_{uuid.uuid4().hex[:12]}'
        self.is_staff = self.role in STAFF_ROLES or self.is_superuser
        super().save(*args, **kwargs)


def generate_customer_number() -> str:
    year = timezone.now().year
    token = uuid.uuid4().hex[:6].upper()
    return f'CTF-{year}-{token}'


class CustomerProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        User,
        on_delete=models.PROTECT,
        related_name='customer_profile',
    )
    customer_number = models.CharField(
        max_length=24,
        unique=True,
        default=generate_customer_number,
        db_index=True,
    )
    phone = models.CharField(max_length=40, blank=True, default='')
    address = models.CharField(max_length=255, blank=True, default='')
    date_of_birth = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    staff_notes = models.TextField(blank=True, default='')
    registered_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-registered_at']

    def __str__(self):
        return f'{self.customer_number} — {self.user.full_name or self.user.email}'
