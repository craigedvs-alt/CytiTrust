# Cytitrustfund Bank Plc — Cloudflare Pages + D1 + R2 Deployment Guide

100% Cloudflare infrastructure with **zero Firebase** and **only completely free API integrations**:

- **Frontend:** Cloudflare Pages (React + Vite + Tailwind CSS)
- **Backend API:** Cloudflare Pages Functions (`functions/api/[[path]].ts`)
- **Database:** Cloudflare D1 (SQLite) — binding `DB`
- **File Storage:** Cloudflare R2 — binding `FILES_BUCKET`
- **Live FX Rates (Free, no key):** ECB Frankfurter API (`api.frankfurter.app`), cached 10 minutes
- **Bot Protection (Free):** Cloudflare Turnstile (optional; enabled when both keys are set)
- **Email Alerts (Free tier, no card required):** Resend (optional; enabled when `RESEND_API_KEY` + `EMAIL_FROM` are set)

---

## Step-by-Step Deployment

Open a terminal inside `02-cloudflare-pages-full/`:

1. Install packages and sign in:
   ```bash
   npm install
   npx wrangler login
   ```
2. Create the D1 database and paste the returned `database_id` into `wrangler.toml`:
   ```bash
   npx wrangler d1 create cytitrustfund-db
   npx wrangler d1 execute cytitrustfund-db --remote --file=./schema.sql
   ```
3. Create the R2 bucket:
   ```bash
   npx wrangler r2 bucket create cytitrustfund-files
   ```
4. Configure required secrets:
   ```bash
   npx wrangler pages secret put SESSION_SECRET
   npx wrangler pages secret put ADMIN_EMAIL
   npx wrangler pages secret put ADMIN_PASSWORD
   ```
   *(If `ADMIN_PASSWORD` is left unset, `/#/admin` shows a one-time first-run setup form to claim the password into D1.)*
5. Configure optional **free** API secrets:
   ```bash
   npx wrangler pages secret put TURNSTILE_SECRET_KEY
   npx wrangler pages secret put RESEND_API_KEY
   npx wrangler pages secret put EMAIL_FROM
   ```
   Set `VITE_TURNSTILE_SITE_KEY` as a build-time variable in Cloudflare Pages if enabling Turnstile.
6. Build and deploy:
   ```bash
   npm run build
   npx wrangler pages deploy dist --project-name=cytitrustfund-bank-plc
   ```
