# CYTITRUSTFUND BANK PLC

Academic Banking Simulation Platform — Public Banking Website, Customer Online Banking Portal, 10-Module Administrator Console, and Double-Entry Ledger Backend.

> **Disclaimer:** Cytitrustfund Bank Plc is an academic software engineering simulation. It is not a licensed bank and does not process real-money payments.

---

## Architecture Overview

- **Frontend (`src/`)**: React 19, TypeScript, Vite, Tailwind CSS v4
  - Public Institutional Homepage (`#top`)
  - Customer Banking Portal (`#/banking`) — Dashboard, My Accounts (`USD`, `EUR`, `GBP`), Transfers, Transaction History, Notifications, Profile & Settings
  - 10-Module Administrator Console (`#/admin`) — Dashboard, Customers, Accounts (with Credit & Debit confirmation flows), Transactions, Pending Approvals, Support Desk (Firestore Live Chat), Staff & Permissions, Audit Logs, Reports (with CSV export), Settings
- **Authentication & Live Chat (`src/lib/firebase.ts`, `firestore.rules`)**: Firebase Authentication (Google Sign-In) + Firestore real-time Support Live Chat
- **Backend (`cytitrustfund-backend/`)**: Python, Django, Django REST Framework, PostgreSQL, Firebase Admin SDK ID token verification, immutable double-entry `Decimal` ledger, maker-checker approval workflow, and immutable `AuditLog`.

---

## Running Locally

### 1. Start the Django & PostgreSQL Backend

See `cytitrustfund-backend/README.md` for full setup details:

```bash
cd cytitrustfund-backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Configure PostgreSQL credentials, DJANGO_SECRET_KEY, FIREBASE_SERVICE_ACCOUNT_PATH, and BOOTSTRAP_SUPER_ADMIN_EMAIL
python manage.py migrate
python manage.py provision_super_admin --email your-admin@example.com --name "Super Admin"
python manage.py seed_academic_data
python manage.py runserver 8000
```

### 2. Start the React Frontend

```bash
cp .env.example .env
# Ensure VITE_BANKING_API_URL=http://localhost:8000
npm install
npm run dev
```

---

## Academic Demonstration Test Procedure

1. Sign in via **Online Banking (`#/banking`)** as a Customer -> verify `CTF-YYYY-XXXX` profile creation and `0.00` initial balances.
2. Open a `USD`, `EUR`, and `GBP` account in **My Accounts** -> verify segregated currencies (`0.00` starting balances).
3. Sign in via **Staff Operations Console (`#/admin`)** as **Client Super Administrator** -> open **Staff & Permissions** and assign **Operations Administrator** and **Transaction Approver** roles to separate accounts.
4. As **Operations Administrator**, inspect the customer in **Customers** or **Accounts**, open **Credit Account**, review the projected balance confirmation screen, and submit.
5. Verify the entry enters **Pending Approvals** and the customer balance has not changed yet.
6. Attempt self-approval -> verify the maker-checker guard blocks it.
7. Sign in as **Transaction Approver** -> open **Pending Approvals** -> approve and post the credit -> verify double-entry ledger rows and updated customer balance.
8. As **Operations Administrator**, initiate an **Administrative Debit** (test both overdraft rejection and valid debit) -> approve as **Transaction Approver**.
9. As **Customer**, initiate a **Customer-to-Customer Transfer** using recipient lookup -> approve as **Transaction Approver** -> confirm both account balances and notification updates.
10. Test **Rejection** of a pending transaction -> verify balances remain unchanged and notification records the reason.
11. Test **Freeze / Unfreeze** on an account -> verify frozen accounts cannot transact.
12. Inspect **Audit Logs** as **Auditor** -> verify immutable action trail.
13. Open **Reports** -> filter by date/currency (`USD`, `EUR`, `GBP` segregated) and export CSV.
