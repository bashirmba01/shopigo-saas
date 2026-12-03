# Shopigo — Offline-First PWA & Sync

Shopigo installs as a PWA and keeps working when the connection drops.
Catalog data is cached in IndexedDB (Dexie); offline sales are queued in a
local **outbox** and pushed to the server when connectivity returns.

## What works offline

| Capability | Offline | Notes |
|---|---|---|
| POS billing (cash / card / split) | ✅ Full | Sale saved to outbox; receipt shown from local data with a **PENDING SYNC** banner and a provisional invoice no `L-<yymmdd>-<seq>` |
| Product / category browse & search | ✅ Full | Served from the last synced Dexie snapshot (includes variants, images, stock) |
| Customer browse (name lookup) | ✅ Full | From cached customer list |
| Receipt reprint (thermal) | ✅ Full | Pending sales reprint from the outbox; synced sales reprint from the last-200 sales snapshot |
| Sales history | ✅ Local | Outbox sales on top with a **Pending** badge, then the last 200 synced sales |
| Topbar status | ✅ Full | Online (green) / Offline (amber) / Syncing (spinner), pending-count badge, **Sync now** button |
| KDS over LAN | ✅ OK | Works as long as the LAN backend is reachable (it doesn't need the internet) |
| Login screen | ✅ Loads | Cached app shell; sign-in itself needs the server once per session |

## Online-preferred (needs a connection)

| Capability | Why |
|---|---|
| Reports, dashboard stats | Computed server-side from live data |
| Settings changes | Written to the server `settings` table |
| Promo-code creation / validation | Validated + counted server-side (atomic `used_count`) |
| Owner panel, billing/renew | Platform-level, server-only |
| Product / customer CRUD | Server is the source of truth; use the online app |
| Image uploads | Multipart upload to the server |
| Charge to table / room | Needs live table/room state |
| A4 invoice / vouchers | Rendered from server data (`/print/*`) |

## How sync works

**Push — outbox → server** (`POST /api/sync/push`, authenticated + tenant-scoped)

1. The browser POSTs `{ sales: [...] }` (max 100 per call).
2. Each sale carries a `client_uuid` (generated with `crypto.randomUUID()` when
   the sale was captured offline). This is the **idempotency key**.
3. The server, inside one transaction per sale:
   - takes an advisory transaction lock on `(tenant_id, client_uuid)` so two
     concurrent retries of the same sale serialize;
   - re-checks `sales` for that `client_uuid` → if found, returns
     `{ client_uuid, sale_id, invoice_no, duplicate: true }` (no double charge);
   - otherwise runs the **same** `prepareSale` + `insertSaleTx` pipeline as
     `POST /api/sales` (stock decrement, FEFO batch allocation, promo
     re-validation, loyalty, audit, day-close guard) and writes `client_uuid`
     atomically with the sale.
   - A `UNIQUE (tenant_id, client_uuid)` constraint is the backstop: on a
     23505 race the server re-reads and returns `duplicate: true`.
4. One bad sale produces a `{ client_uuid, error, status }` entry; every other
   sale still processes (per-request error isolation).
5. The client deletes an outbox row only when the server acknowledges it
   (`sale_id` present, including `duplicate: true`). If the response is lost
   after the server committed, the retry returns `duplicate: true` and the row
   is then deleted — **no lost sales, no double sales**.

**Pull — server → device** (`GET /api/sync/pull`)

Returns `{ server_time, products, categories, customers, promo_codes, settings,
sales }`. The client replaces its Dexie stores wholesale (**server-wins**):
- `products` — active products with `sale_rate`, `stock_qty`, variants, image
  URLs (the PWA keeps the same field names as `/api/products`, so POS renders
  unchanged);
- `categories` — derived from the product `category` column (there is no
  categories table);
- `customers` — active customers with balances;
- `promo_codes` — all codes (validation still happens server-side at push);
- `settings` — key→value map (tax rate, store name, …);
- `sales` — last 200 sales with items, for offline history + reprint.

**Sync triggers:** on login/app boot, on the browser `online` event, every
60 s while online, and manually via the topbar **Sync now** button (toast:
"N sales synced"). Pending count polls every 10 s.

## Semantics & caveats

- **Sales are append-only.** Offline sales never update existing server rows;
  they always create new ones. Catalog data is server-wins snapshots.
- **Stock is provisional until synced.** The app decrements the local cache so
  the same item can't be oversold offline on one device, but the server is
  authoritative. If an offline sale pushes against stock that sold out online
  meanwhile, the push fails with a 400 entry and the sale stays in the outbox
  for manual resolution (adjust stock / re-push).
- **Day-close guard applies at push time.** An offline sale queued before
  close but synced after the day is closed is rejected (400) and stays in the
  outbox — it cannot be posted into a closed day.
- **Invoice numbers:** offline receipts show `L-<yymmdd>-<seq>` (local,
  sequential per day per device). The real `INV-<yyyymmdd>-####` number is
  minted by the server during push (per-tenant advisory lock, same as online
  sales).
- **Promo codes** can't be applied while offline (they need server validation);
  the push endpoint still re-validates any `promo_code` it receives.
- **Discount permission** is enforced on push exactly like `POST /api/sales`.
- The service worker precaches the app shell (`navigateFallback: index.html`)
  and uses NetworkFirst (5 s timeout) for `/api/*` GETs in the `api-cache`.
  The Dexie outbox/snapshots are the durable offline store; the SW cache is a
  best-effort network buffer.

## Files

- Backend: `backend/src/routes/sync.js` (`initSyncSchema`, `POST /api/sync/push`,
  `GET /api/sync/pull`), mounted in `backend/src/index.js` at `/api/sync`.
- Frontend: `frontend/src/offline/db.js` (Dexie schema), `frontend/src/offline/sync.js`
  (`pullAll`, `pushOutbox`, `syncNow`), `frontend/src/offline/useOffline.js`,
  `frontend/src/components/SyncBadge.jsx`, SW via `vite-plugin-pwa` in
  `frontend/vite.config.js`, icons in `frontend/public/icon-*.svg`.
