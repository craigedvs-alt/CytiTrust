# Cytitrustfund Bank Plc — Django & PostgreSQL Banking Backend

Academic banking simulation backend built with **Python**, **Django**, **Django REST Framework**, **PostgreSQL**, and **Firebase Admin SDK** token verification.

> **Disclaimer:** Cytitrustfund Bank Plc is an academic software engineering simulation. It is not a licensed bank and does not process real-money payments.

---

## Architecture

```
React + TypeScript Frontend (Firebase Auth + Firestore Live Chat)
        │
        │  Authorization: Bearer <Firebase ID Token>
        ▼
Django REST Framework API (/api/v1/)
  ├── accounts      (Firebase token verification, 6-role RBAC, CustomerProfile)
  ├── banking       (USD, EUR, GBP accounts + system clearing accounts)
  ├── transactions  (Maker-checker workflow, atomic Decimal double-entry LedgerEntry, reversals)
  ├── audit         (Immutable AuditLog trail)
  ├── notifications (Customer & approver notifications)
  └── reports       (Currency-segregated summaries + CSV export)
        │
        ▼
PostgreSQL Database
```

---

## Prerequisites

- Python 3.11+
- PostgreSQL 15+
- A Firebase service account JSON file (`FIREBASE_SERVICE_ACCOUNT_PATH`) matching the frontend Firebase project

---

## Local Setup & Database Migration

1. **Create a Python virtual environment and install dependencies:**
   ```bash
   cd cytitrustfund-backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and set:
   - `DJANGO_SECRET_KEY` (a strong random secret)
   - `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`
   - `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_PATH` (absolute path to your downloaded Firebase Admin service account JSON; **never commit this JSON or expose it to Vite**)
   - `BOOTSTRAP_SUPER_ADMIN_EMAIL` (your administrator Google email address)
   - `CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000`

3. **Create the PostgreSQL database:**
   ```sql
   CREATE DATABASE cytitrustfund_bank;
   CREATE USER cytitrustfund_app WITH PASSWORD 'your_strong_password';
   GRANT ALL PRIVILEGES ON DATABASE cytitrustfund_bank TO cytitrustfund_app;
   ```

4. **Run migrations:**
   ```bash
   python manage.py migrate
   ```

5. **Provision the Client Super Administrator & clearing accounts:**
   ```bash
   python manage.py provision_super_admin --email your-admin@example.com --name "Your Name"
   ```

6. **(Optional) Seed realistic academic demonstration data:**
   ```bash
   python manage.py seed_academic_data
   ```

7. **Start the API server on port 8000:**
   ```bash
   python manage.py runserver 8000
   ```

---

## Running Automated Backend Tests

With PostgreSQL configured (or using SQLite in-memory mode strictly for unit tests):

```bash
USE_SQLITE_FOR_TESTS=1 python manage.py test
```

The test suite (`tests/test_banking_system.py`) verifies:
- Firebase Bearer token verification & email-verified enforcement
- Default `customer` role provisioning and privilege-escalation prevention
- RBAC boundaries across all 6 roles (`customer`, `support_officer`, `operations_admin`, `transaction_approver`, `auditor`, `super_admin`)
- Strict `USD`, `EUR`, and `GBP` currency enforcement
- Administrative credit & debit maker-checker workflows (including overdraft prevention and self-approval blocking)
- Atomic double-entry `LedgerEntry` posting and compensating reversals
- Immutability of `LedgerEntry` and `AuditLog`
- Currency-segregated reporting

---

## Core API Endpoints (`/api/v1/`)

- `GET /api/v1/health/` — Service health check
- `GET /api/v1/auth/me/` — Current authenticated user & customer profile
- `GET,PATCH /api/v1/auth/profile/` — Customer self-profile view/update
- `GET,POST /api/v1/auth/customers/` — Staff customer directory & onboarding
- `GET,PATCH /api/v1/auth/customers/<id>/` & `POST .../toggle-active/` — Customer maintenance
- `GET,POST /api/v1/auth/staff/` & `PATCH /api/v1/auth/staff/<id>/role/` — Super Admin staff role assignment
- `GET,POST /api/v1/my-accounts/` — Customer multi-currency accounts
- `GET /api/v1/accounts/lookup/?account_number=...` — Safe recipient verification for transfers
- `GET,POST /api/v1/admin/accounts/` & `freeze/`, `unfreeze/`, `close/` — Admin account lifecycle
- `GET /api/v1/my-transactions/` & `POST /api/v1/transfers/` — Customer history & transfer submission
- `GET /api/v1/admin/transactions/` & `POST .../reverse/` — Full ledger & reversals
- `POST /api/v1/admin/credits/` & `POST /api/v1/admin/debits/` — Operations Admin credit/debit initiation
- `GET /api/v1/admin/approvals/` & `POST .../<id>/approve/` | `reject/` — Transaction Approver queue
- `GET /api/v1/audit-logs/` — Read-only immutable audit logs
- `GET /api/v1/notifications/` & `POST .../<id>/read/` | `read-all/` — Notifications
- `GET /api/v1/reports/summary/` & `GET /api/v1/reports/export-csv/` — Currency-segregated reports & CSV export
