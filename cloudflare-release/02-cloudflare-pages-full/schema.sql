-- Cytitrustfund Bank Plc — Cloudflare D1 Database Schema (SQLite)
-- Zero-Firebase architecture: all customer auth, banking accounts, ledger transactions,
-- live support chat, onboarding applications, R2 file metadata, settings, and audit logs.
--
-- Apply locally:  npx wrangler d1 execute cytitrustfund-db --local --file=./schema.sql
-- Apply remotely: npx wrangler d1 execute cytitrustfund-db --remote --file=./schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

CREATE TABLE IF NOT EXISTS bank_accounts (
  uid TEXT PRIMARY KEY,
  owner_name TEXT NOT NULL,
  owner_email TEXT NOT NULL COLLATE NOCASE,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'under_review', 'restricted')),
  account_number_usd TEXT NOT NULL,
  account_number_eur TEXT NOT NULL,
  account_number_gbp TEXT NOT NULL,
  balance_usd REAL NOT NULL DEFAULT 0,
  balance_eur REAL NOT NULL DEFAULT 0,
  balance_gbp REAL NOT NULL DEFAULT 0,
  risk_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bank_accounts_email ON bank_accounts (owner_email);

CREATE TABLE IF NOT EXISTS transactions (
  tx_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  owner_email TEXT NOT NULL COLLATE NOCASE,
  currency TEXT NOT NULL CHECK (currency IN ('USD', 'EUR', 'GBP')),
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount REAL NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL,
  reference TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('transfer', 'deposit', 'withdrawal', 'adjustment', 'fee')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'declined')),
  initiated_by TEXT NOT NULL CHECK (initiated_by IN ('user', 'admin')),
  admin_note TEXT NOT NULL DEFAULT '',
  effective_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_owner_uid ON transactions (owner_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions (status, created_at DESC);

CREATE TABLE IF NOT EXISTS chat_threads (
  thread_id TEXT PRIMARY KEY,
  visitor_uid TEXT NOT NULL,
  visitor_name TEXT NOT NULL,
  visitor_email TEXT NOT NULL COLLATE NOCASE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  last_message_text TEXT NOT NULL,
  last_sender_role TEXT NOT NULL CHECK (last_sender_role IN ('visitor', 'admin')),
  unread_for_admin INTEGER NOT NULL DEFAULT 0,
  unread_for_visitor INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_threads_visitor ON chat_threads (visitor_uid, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_threads_updated ON chat_threads (updated_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  message_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  sender_uid TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('visitor', 'admin')),
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (thread_id) REFERENCES chat_threads (thread_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages (thread_id, created_at ASC);

CREATE TABLE IF NOT EXISTS onboarding_applications (
  app_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  mobile_country_code TEXT NOT NULL,
  mobile_number TEXT NOT NULL,
  country_of_residence TEXT NOT NULL,
  current_stage TEXT NOT NULL DEFAULT 'personal_information',
  completed_stages_json TEXT NOT NULL DEFAULT '["registration"]',
  status TEXT NOT NULL DEFAULT 'APPLICATION STARTED',
  account_status TEXT NOT NULL DEFAULT 'APPLICATION STARTED',
  approval_type TEXT,
  status_note TEXT NOT NULL DEFAULT '',
  personal_info_json TEXT,
  kyc_json TEXT,
  account_config_json TEXT,
  password_hash TEXT,
  pin_hash TEXT,
  security_updated_at INTEGER NOT NULL DEFAULT 0,
  demo_account_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  submitted_at INTEGER,
  verification_duration_seconds INTEGER,
  verification_deadline INTEGER,
  approved_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_onboarding_email ON onboarding_applications (email);
CREATE INDEX IF NOT EXISTS idx_onboarding_status ON onboarding_applications (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS onboarding_documents (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('front', 'back')),
  r2_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_at INTEGER NOT NULL,
  UNIQUE (app_id, side),
  FOREIGN KEY (app_id) REFERENCES onboarding_applications (app_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_onboarding_docs_app ON onboarding_documents (app_id);

CREATE TABLE IF NOT EXISTS admin_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  timestamp INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  app_id TEXT,
  detail TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_ts ON audit_logs (timestamp DESC);

-- Default onboarding review timer (6 hours = 21600 seconds)
INSERT OR IGNORE INTO admin_settings (setting_key, setting_value, updated_at)
VALUES ('verification_duration_seconds', '21600', strftime('%s', 'now') * 1000);
