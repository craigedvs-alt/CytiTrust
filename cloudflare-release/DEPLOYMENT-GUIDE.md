# Cytitrustfund Bank Plc — Cloudflare Deployment Package

This package separates the site cleanly so you can publish the frontend on **Cloudflare Pages** and deploy the backend services independently if you need them.

## Folder Structure

- `01-pages-static/` — Pre-built static site (`index.html`, `assets/`, `_redirects`, `_headers`, `robots.txt`). Ready to upload straight to Cloudflare Pages (**Direct Upload**).
- `02-frontend-source/` — Clean React + Vite + TypeScript frontend source with `wrangler.toml`, `public/_redirects`, `public/_headers`, and an optional `/api/*` proxy function (`functions/api/[[path]].ts`) for Cloudflare Pages **Git or Wrangler deploys**.
- `03-backend-onboarding-node/` — Standalone Express onboarding server (`server.ts`) for `/api/onboarding/*`.
- `04-backend-django/` — Optional Django REST Framework banking backend (PostgreSQL).
- `05-firebase/` — Firebase Firestore security rules, blueprint, and public web config.

> Note: Private runtime customer data (`.data/`) and unreferenced raw media (`MEDIA FILES/`) were excluded for security and cleanliness. All active images are already bundled inside `01-pages-static/assets/` and `02-frontend-source/src/assets/`.

---

## Option A: Fastest Deploy (Cloudflare Pages Direct Upload)

1. Go to **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Upload assets**.
2. Upload the contents of **`01-pages-static/`** (or zip its contents).
3. Click **Deploy site**.
   - `_redirects` automatically handles clean SPA routes like `/register`, `/dashboard`, `/admin`, and `/banking`.
   - `_headers` applies security headers and immutable caching for hashed assets.

## Option B: Git / Wrangler Deploy (Recommended for Updates & API Proxy)

1. Push the contents of **`02-frontend-source/`** to a Git repository.
2. In **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
3. (Optional) Add Environment Variables in Cloudflare Pages:
   - `VITE_BANKING_API_URL` — URL of your hosted Django banking API (if used).
   - `ONBOARDING_API_URL` — URL of your hosted Node onboarding server (enables `functions/api/[[path]].ts` to proxy `/api/*` on the same domain with no CORS issues).

---

## Required Firebase Step After Publishing

Add your live Cloudflare domain (for example, `your-site.pages.dev` and any custom domain) to:
**Firebase Console** → **Authentication** → **Settings** → **Authorized domains**

Without this step, Google Sign-In and Firebase Auth popups will be rejected on the live Cloudflare domain.

---

## Running the Onboarding API (`03-backend-onboarding-node/`)

Cloudflare Pages serves static sites and edge functions; it cannot persist local disk files (`.data/onboarding-store.json` and `.data/uploads/`). If you need the live onboarding registration/upload backend, host `03-backend-onboarding-node/` on a Node host with persistent disk (e.g., Render, Railway, Fly.io, or a VPS):

```bash
cd 03-backend-onboarding-node
npm install
# Set ONBOARDING_SESSION_SECRET and PORT in your host environment
npm start
```

Then set `ONBOARDING_API_URL` in Cloudflare Pages (`02-frontend-source` deploy) to point to that server's HTTPS URL.
