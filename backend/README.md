# Shopigo Backend (SaaS)

Node.js + Express + **PostgreSQL** multi-tenant API for the Shopigo all-in-one POS.

## Requirements

- Node.js 18+
- npm
- PostgreSQL 14+ (local or hosted)

## Setup

```bash
cd backend
npm install
cp .env.example .env        # then edit .env (DATABASE_URL at minimum; JWT_SECRET auto-generates in installer mode, set it yourself for cloud)
createdb shopigo             # or create the DB however you like
npm run seed                # platform owner + plans + Demo Tenant + sample data
npm start                   # or: npm run dev (auto-reload)
```

Server runs at **http://localhost:4000**. CORS is enabled for
`http://localhost:5173` (the Vite frontend).

### Environment variables

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string, e.g. `postgres://user:pass@localhost:5432/shopigo` |
| `JWT_SECRET` | Secret for signing JWTs (>= 32 chars). Cloud: required in host env. Installer mode (`MODE=installer`): auto-generated into `.env` on first start if unset/placeholder. Boot fails closed otherwise |
| `JWT_EXPIRES_IN` | Token lifetime (default `12h`) |
| `LICENSE_PUBLIC_KEY` | Optional Ed25519 public key (PEM) for MBA2 installer-license verification. A production key is baked into `src/licenseCrypto.js`; set this only to rotate keys. Keys are signed vendor-side with `scripts/sign-license.mjs --key <private.pem>` |
| `PORT` | HTTP port (default `4000`) |
| `ADMIN_PASSWORD` | Demo Tenant admin password used by `npm run seed` (default `admin123`) |
| `OWNER_PASSWORD` | Platform owner password used by `npm run seed`. If unset, a **random** password is generated and printed ONCE — save it immediately |

## Seeded data (`npm run seed`, idempotent)

- **Platform owner:** username `owner`. Password from `OWNER_PASSWORD`, otherwise
  random and printed once in a boxed banner.
- **Plans:** Starter (Rs 1500/mo, 1 branch, 3 users), Business (Rs 3000/mo,
  3 branches, 10 users), Enterprise (custom).
- **Demo Tenant** (pack `retail`, status `active`) with a `Main Branch`, an
  active Starter subscription, and admin login **admin / admin123**
  (or `ADMIN_PASSWORD`). Change it right away via `POST /api/auth/change-password`.
- ~12 sample products across Grocery / Cosmetics / Household (3 deliberately
  low on stock), including a Matte Lipstick with 3 shade variants, plus the
  `HOT-001` Room Charges service product.
- Light sample data: 2 suppliers, 1 draft PO, 5 customers, 4 employees with
  PINs (1234/2345/3456/4567), 6 tables, 8 rooms, 4 appointments, product
  batches (1 expiring soon, 1 expired), 2 expenses, default settings.

## Migrating the old SQLite database (one-shot)

If you ran the pre-SaaS MVP, its data lives in `backend/data/shopigo.db`.
Import it into the Demo Tenant with:

```bash
npm install --no-save better-sqlite3   # only needed for this one command
npm run migrate:sqlite
```

This replaces the Demo Tenant's business rows (preserving ids/FKs) and sets
`tenant_id` on every row. After verifying the import, **delete**
`backend/data/shopigo.db` — PostgreSQL is the live database now and the
SQLite file must not be mistaken for one.

## Multi-tenancy contract

- `tenant_id` on every business table, always taken from the verified JWT —
  never from client input. `requireTenant` middleware rejects any request that
  sends a mismatched `tenant_id`/`tenantId` (403).
- JWT payload: `{id, username, role, kind: 'user'|'employee', tenant_id, branch_id}`;
  platform owners get `{id, username, kind: 'platform_owner'}` (no tenant).
- `branch_id` on `sales`, `users`, `employees` records which branch the row
  belongs to (sales take it from the token; users/employees default to the
  creator's branch, overridable by admins).
- Suspended tenants: login and every authenticated request return
  `403 {error, suspended: true}`.
- Public signup: `POST /api/public/signup` (rate-limited 5/hour/IP) creates
  tenant (trial) + Main Branch + admin user + 14-day Starter trial subscription
  in one transaction. No auto-login — sign in at `POST /api/auth/login`.

## Subscription billing + platform owner panel

- **Subscription gate** (`src/subscription.js`, mounted as `app.use('/api',
  requireActiveSubscription)` before the business routers): every tenant API
  call checks the tenant's subscription. Past `expires_at` + **7-day grace**
  → `402 {error, expired: true, expires_at}`; inside the grace window the
  request proceeds with an `X-Subscription-Grace: true` response header;
  suspended tenants → `403 {suspended: true}`. Skipped: `/api/public/*`,
  `/api/auth/login`, `/api/auth/pin-login`, `/api/health`, `/api/owner/*`,
  and the tenant's own `/api/billing/renew-request` + `/api/billing/status`
  (a tenant must be able to file a payment claim and see their plan even when
  expired). The gate runs auth inline when it hasn't run yet, so it works
  ahead of the per-route `requireAuth` in each router.
- **Renewal semantics**: renewing adds months from the *later* of "now" and
  the current expiry (expired tenants get a full fresh period), flips the
  subscription to `active`, and promotes `trial` tenants to `active`.
  Suspended tenants are NOT auto-unsuspended by a renewal.
- **Manual payments**: the platform runs on JazzCash/Easypaisa paid to the
  owner's number. The tenant admin files a claim via
  `POST /api/billing/renew-request {months, ref}` → `billing_requests` row
  (`status: 'pending'`); the owner approves it in the owner panel after
  confirming the money arrived.
- **Online payments**: `src/billing/gateways.js` is a clearly-marked STUB.
  Real JazzCash/Easypaisa integration needs the owner's own merchant
  credentials in `.env` (never in code) plus a signed server-side webhook —
  it must never be faked.
- **Owner panel**: frontend route `/owner` (outside the tenant sidebar).
  `OwnerLogin` mints a platform JWT stored separately as `shopigo_owner_token`;
  `OwnerPanel` shows MRR / active trials / expiring ≤7d / suspended stats,
  the tenants table (suspend/unsuspend, extend, change plan), and the pending
  billing-request queue (approve/reject). No tenant-delete endpoint exists
  anywhere by design — suspension never deletes data.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/owner/login` | — | `{username,password}` → platform JWT (`kind: 'platform_owner'`); inactive → 401 |
| GET | `/api/owner/stats` | owner | `{mrr, activeTrials, expiringIn7Days, suspendedCount}`; MRR = Σ plan price over `active` tenants |
| GET | `/api/owner/tenants?status=` | owner | id, business_name, business_type, pack, status, plan, expires_at, user_count, branch_count |
| POST | `/api/owner/tenants/:id/suspend` | owner | status flip only — data untouched |
| POST | `/api/owner/tenants/:id/unsuspend` | owner | back to `active` — data intact |
| POST | `/api/owner/tenants/:id/extend` | owner | `{months}` — same renewal semantics as billing renew |
| PUT | `/api/owner/tenants/:id/plan` | owner | `{plan_id}` — plan switch only, expiry untouched |
| GET | `/api/owner/plans` | owner | all plans (change-plan modal) |
| POST | `/api/owner/billing-requests/:id/approve` | owner | transactional: extends subscription + marks `approved` |
| POST | `/api/owner/billing-requests/:id/reject` | owner | marks `rejected` |
| POST | `/api/billing/renew` | owner | `{tenant_id, months}` → new `expires_at` |
| POST | `/api/billing/renew-request` | admin | `{months, ref}` → `201` pending claim (gate-exempt) |
| GET | `/api/billing/status` | yes | current tenant's plan/expiry (gate-exempt) |
| GET | `/api/billing/requests?status=` | owner | payment claims with tenant names (default `pending`) |

## API summary

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/public/signup` | — | `{business_name, business_type, owner_name, username, password, phone}` → `201 {ok, message}` |
| POST | `/api/auth/login` | — | `{username,password}` → `{token, user}` (usernames are globally unique) |
| POST | `/api/auth/pin-login` | — | `{pin, tenant_id?}` → `{token, user}` (token carries `tenant_id`) |
| POST | `/api/auth/change-password` | yes | `{oldPassword,newPassword}` (min 6) |
| GET | `/api/products?q=&category=&active=1` | yes | products with embedded `variants` |
| POST | `/api/products` | yes | requires `name`, `sale_rate`; optional `variants: []` |
| PUT | `/api/products/:id` | yes | partial update; `variants: []` replaces all variants |
| DELETE | `/api/products/:id` | yes | soft delete |
| POST | `/api/sales` | yes | atomic sale; `201` with `{id, invoice_no, total, change, ...}` |
| GET | `/api/sales?page=1&limit=20` | yes | newest first, `{data,total,page,limit}` |
| GET | `/api/sales/:id` | yes | sale + `items[]` with `product_name` |
| GET | `/api/dashboard/stats` | yes | `{todaySales, transactions, avgBill, lowStockCount, trend[7], topProducts[5], paymentSplit}` |
| GET | `/api/settings` | yes | object of key→value (per tenant) |
| PUT | `/api/settings` | admin | `{key, value}` upsert (per tenant) |

Auth header: `Authorization: Bearer <token>`. Sales are created in a single
Postgres transaction: stock is validated, then decremented together with the
sale + line items — insufficient stock returns `400` with nothing written.
Invoice numbers are per-tenant per-day sequences: `INV-YYYYMMDD-####`
(guarded by a per-tenant advisory lock against concurrent duplicates).

## Production deploy

The production stack (Docker: Postgres + API + Caddy web frontend) is
documented and packaged at the **repo root** — see
[`../deploy/DEPLOY.md`](../deploy/DEPLOY.md) for the full VPS walkthrough
(Docker install, secrets, DNS, build, seed, firewall) and
[`../deploy/BACKUP.md`](../deploy/BACKUP.md) for nightly `pg_dump` backups.

Quick reference:

```bash
cp .env.production.example .env.production   # fill secrets (never commit)
ln -sf .env.production .env
docker compose up -d --build
docker compose exec api npm run seed         # prints the one-time owner password
```

The API image is built from [`Dockerfile`](Dockerfile); the frontend is built
into a Caddy image via [`../Dockerfile.web`](../Dockerfile.web) with the
frontend's API base baked in at build time — set `VITE_API_URL` in
`.env.production` to the full public HTTPS origin (empty string falls back to
`http://localhost:4000`, see DEPLOY.md).
