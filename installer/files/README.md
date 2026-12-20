# Shopigo — On-Premise Installer

One-box Shopigo for a shop/branch PC: the backend, the built web app and a
one-time **license key** model (no cloud subscription). The backend serves the
frontend itself, so everything runs on **http://localhost:4000**.

## Requirements

- **Node.js 20 LTS** — https://nodejs.org
- **PostgreSQL 16** — https://www.postgresql.org/download

## Install steps

1. **Create the database** (psql or pgAdmin):
   ```sql
   CREATE DATABASE shopigo;
   CREATE USER shopigo WITH PASSWORD 'choose-a-strong-password';
   GRANT ALL PRIVILEGES ON DATABASE shopigo TO shopigo;
   ```

2. **Configure**: copy `backend/.env.example` → `backend/.env` and fill in:
   - `DATABASE_URL` — e.g. `postgresql://shopigo:choose-a-strong-password@localhost:5432/shopigo`
   - `JWT_SECRET` — optional here: in installer mode the server
     generates a unique per-box secret into `backend/.env` on first
     start. To set your own instead:
     ```
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
     (Cloud/SaaS deployments must always set a real value in the host
     environment — auto-generation is installer-only.)

3. **Start**:
   - Windows: double-click **`start-windows.bat`**
   - Linux/macOS: `chmod +x start-linux.sh && ./start-linux.sh`

   First run installs backend dependencies, seeds the demo data and starts
   the server. Later runs just seed (safe) and start.

4. **Open** http://localhost:4000 and sign in:
   - Username: `admin` · Password: `admin123` (or your `ADMIN_PASSWORD`)
   - ⚠️ Change the password immediately: Settings → Users.

## License key

The box ships with a **demo license** already activated by the seed:

```
SHOPIGO-DEMO-INSTALLER-2026   (valid 1 year, 5 devices)
```

For a real customer the vendor issues their own key. The customer activates it
at **Settings → License** (or the `/license` page): paste the key, press
**Activate** — this PC is registered as a device. The device cap
(`max_devices`) limits how many PCs can share one key.

**If the license lapses:** sign-ins stop with "License expired — contact
support". There is a **7-day grace period** after expiry. Nothing is ever
deleted — a suspended/expired license only blocks new logins until a valid
key is activated.

## Vendor: renew / suspend a key

As the tenant **admin**, on the box (or over its API):

```bash
# Renew for 1 more year
curl -X PATCH http://localhost:4000/api/license/admin \
  -H "Authorization: Bearer <ADMIN_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"expires_at": "2027-09-16T00:00:00Z"}'

# Suspend (blocks logins immediately, keeps all data)
curl -X PATCH http://localhost:4000/api/license/admin \
  -H "Authorization: Bearer <ADMIN_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"status": "suspended"}'

# Reactivate / change device cap
curl -X PATCH http://localhost:4000/api/license/admin \
  -H "Authorization: Bearer <ADMIN_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"status": "active", "max_devices": 5}'
```

To issue a brand-new key for a customer, insert it into the `licenses` table
(`license_key`, `tenant_id` = the box's tenant, `type='installer'`,
`status='active'`, `expires_at`, `max_devices`); the customer's first
activation binds it to their box automatically.

## Notes

- Data lives in **PostgreSQL on this machine** — back it up (Settings → Backup).
- Product images land in `backend/uploads/`.
- Logs print to the console; the license is re-checked every 24h (`[license] …`).
