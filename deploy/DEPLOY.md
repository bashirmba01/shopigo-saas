# Shopigo Production Deploy — Ubuntu 22.04 / 24.04 VPS

Canonical install dir: `/opt/shopigo`. Three containers: `db` (Postgres 16),
`api` (Node backend), `web` (Caddy: static frontend + reverse proxy, auto HTTPS).

## a) Install Docker (official repo)

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER   # log out and back in so `docker` works without sudo
```

## b) Get the project

```bash
sudo mkdir -p /opt/shopigo && sudo chown $USER:$USER /opt/shopigo
# option 1 — git:
git clone <your-repo-url> /opt/shopigo
# option 2 — copy the shopigo-mvp folder from your machine:
# scp -r shopigo-mvp user@VPS_IP:/opt/shopigo
cd /opt/shopigo
```

## c) Configure secrets

```bash
cd /opt/shopigo
cp .env.production.example .env.production
ln -sf .env.production .env          # compose reads .env by default
```

Edit `.env.production` and set **all** of these:

| Var | How to fill |
|---|---|
| `DOMAIN` | your domain, e.g. `app.yourshop.pk` |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `JWT_SECRET` | `openssl rand -hex 32` (required for cloud deploys; the on-premise installer auto-generates one per box on first start) |
| `VITE_API_URL` | `https://app.yourshop.pk` (same as DOMAIN, with https) — see note below |
| `ADMIN_PASSWORD` | a strong password for the Demo Tenant admin |
| `OWNER_PASSWORD` | leave **empty** — seed prints a random one once (see step g) |

> ⚠️ **Do NOT build with an empty `VITE_API_URL`.** The frontend resolves its
> API base as `import.meta.env.VITE_API_URL || 'http://localhost:4000'`, so
> an empty string falls back to `http://localhost:4000` and the live site
> would call a dead local backend. Until the frontend treats empty as
> relative URLs, always set `VITE_API_URL` to the full public HTTPS origin
> (same domain — requests stay same-origin through Caddy).

## d) Point DNS at the VPS

Create an **A record** for your domain → the VPS public IP (and `www` if you
want it; Caddy can serve both if you add the second name to the Caddyfile).

```bash
dig +short app.yourshop.pk   # must print your VPS IP before step e
```

## e) Build and start

```bash
cd /opt/shopigo
docker compose up -d --build
docker compose ps            # db (healthy), api (up), web (up)
```

## f) Verify

```bash
curl http://localhost:4000/api/health          # direct to api container network… (see note)
```

Better, through Caddy (this is what users hit):

```bash
curl -k https://app.yourshop.pk/api/health
# {"ok":true,"service":"shopigo-backend"}
```

Then open `https://app.yourshop.pk` in a browser — you should see the Shopigo
login screen with a valid certificate.

> Note: `api` is not published to the host, so `curl http://localhost:4000`
> from the VPS will fail — that is expected. Test via Caddy (`/api/health`)
> or from inside the container network:
> `docker compose exec api wget -qO- http://localhost:4000/api/health`.

## g) Seed: platform owner + plans + Demo Tenant

```bash
cd /opt/shopigo
docker compose exec api npm run seed
docker compose logs api | grep -A 12 "OWNER PASSWORD"   # one-time banner
```

Save the **random owner password** now — it is printed once and never stored
anywhere else. Seed is idempotent; safe to re-run. The Demo Tenant admin is
`admin` / your `ADMIN_PASSWORD`.

## h) Change the admin password on first login

Log in as `admin` at `https://app.yourshop.pk`, then call:

```bash
curl -X POST https://app.yourshop.pk/api/auth/change-password \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"oldPassword":"<ADMIN_PASSWORD>","newPassword":"<NEW_STRONG_PASSWORD>"}'
```

(or use whatever change-password UI exists; minimum 6 chars).

## i) Firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

Ports 80/443 are required for Caddy (HTTP-01 challenge + traffic); 22 keeps
your SSH access.

## j) Common pitfalls

- **DNS not propagated → no HTTPS yet.** Caddy retries issuance in the
  background. Check `docker compose logs web` for `certificate obtained`;
  meanwhile `http://DOMAIN` already works. Don't rebuild — just wait/retry.
- **Frontend calls localhost:4000.** You built with an empty/wrong
  `VITE_API_URL`. Rebuild: fix the var in `.env.production`,
  `docker compose build web && docker compose up -d web`.
- **JWT_SECRET rotated → all users logged out.** Expected; tokens are signed
  with it. Rotate only deliberately.
- **Forgot owner password.** Re-run `docker compose exec api npm run seed`
  with `OWNER_PASSWORD` **unset** — a new random one prints once. Or set
  `OWNER_PASSWORD=<new>` in `.env.production` and re-run seed to force it.
- **Compose can't find vars.** Every compose command needs the env file:
  from `/opt/shopigo` with the `.env` symlink in place, plain
  `docker compose …` works. Else add `--env-file .env.production`.
- **Disk full from images/volumes.** `docker system df`; prune with
  `docker system prune -a` (careful: removes unused images). `pgdata`
  volume is never pruned while the stack references it.

## Updating later

```bash
cd /opt/shopigo
git pull                                  # or re-copy files
docker compose up -d --build              # rebuilds changed images, keeps volumes
docker compose exec api npm run seed      # safe: idempotent, picks up new seed data
```
