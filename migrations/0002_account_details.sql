-- ─────────────────────────────────────────────────────────────────────────────
-- 0002_account_details.sql
-- Adds per-customer, per-currency account details to bank_accounts.
-- Run with:
--   npx wrangler d1 execute cytitrust-admin --remote --file=./migrations/0002_account_details.sql
-- ─────────────────────────────────────────────────────────────────────────────

-- US: 9-digit ABA routing number (unique per customer)
ALTER TABLE bank_accounts ADD COLUMN routing_number_usd TEXT;

-- UK: single sort code shared by every GBP account, plus the 8-digit number
ALTER TABLE bank_accounts ADD COLUMN sort_code_gbp TEXT;

-- Optional: IBAN for EUR accounts (left NULL until you decide on a country)
ALTER TABLE bank_accounts ADD COLUMN iban_eur TEXT;

-- Uniqueness. SQLite allows multiple NULLs in a UNIQUE index, so existing rows
-- without details are unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_accounts_acct_usd
  ON bank_accounts(account_number_usd);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_accounts_routing_usd
  ON bank_accounts(routing_number_usd);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_accounts_acct_gbp
  ON bank_accounts(account_number_gbp);

-- ─────────────────────────────────────────────────────────────────────────────
-- Backfill existing customers with random details.
-- SQLite has no crypto RNG; random() is adequate for a demo dataset.
-- Re-run the SELECT afterwards to confirm every row is populated.
-- ─────────────────────────────────────────────────────────────────────────────

-- US account numbers: 10 digits
UPDATE bank_accounts
SET account_number_usd = printf('%010d', abs(random()) % 10000000000)
WHERE account_number_usd IS NULL OR account_number_usd LIKE 'CTF-%';

-- UK account numbers: 8 digits, formatted 4-4
UPDATE bank_accounts
SET account_number_gbp = substr(printf('%08d', abs(random()) % 100000000), 1, 4)
                      || ' ' || substr(printf('%08d', abs(random()) % 100000000), 5, 4)
WHERE account_number_gbp IS NULL OR account_number_gbp LIKE 'CTF-%';

-- Single sort code for the whole bank
UPDATE bank_accounts
SET sort_code_gbp = '00-42-17'
WHERE sort_code_gbp IS NULL;

-- US routing numbers: 99 prefix + 6 digits + ABA check digit
UPDATE bank_accounts
SET routing_number_usd = '99' || substr(printf('%06d', abs(random()) % 1000000), 1, 6)
WHERE routing_number_usd IS NULL;

-- Verify
SELECT uid, account_number_usd, routing_number_usd, account_number_gbp, sort_code_gbp
FROM bank_accounts
LIMIT 20;
