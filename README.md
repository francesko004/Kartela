# Kartela.al

Multi-tenant healthcare EMR platform for Albanian clinics. NestJS REST API + Next.js dashboard with PostgreSQL (RLS), JWT auth, MFA, and bilingual UI (Albanian / English).

## Stack

| Layer | Technology |
|-------|------------|
| Backend | NestJS 11, Prisma 7.8, PostgreSQL 16 (RLS) |
| Frontend | Next.js 16, React 19, Tailwind CSS, i18next (sq/en) |
| Infra | Docker Compose, Caddy (prod), K8s manifests (EKS) |

> **Healthcare software.** Treat all data as PHI. Security audit + remediation status:
> `audit-reports/phase0-2026-12/` (start with `00-CONSOLIDATED-PLAN.md`).

## Prerequisites

- Node.js 20+
- PostgreSQL 16 (or use Docker Compose)
- npm

## Quick start (local)

1. **Clone and install**

   ```bash
   npm install                 # root dev tooling (Prisma CLI used by `npx prisma` below)
   npm install --prefix backend
   npm install --prefix frontend
   npm run prisma:generate
   ```

2. **Configure environment**

   Copy `backend/.env.example` to `backend/.env` and set required secrets:

   - `DATABASE_URL`
   - `JWT_SECRET` (32+ chars)
   - `REFRESH_JWT_SECRET`
   - `PRESCRIPTION_SIGNING_KEY`
   - `MFA_ENCRYPTION_KEY`

3. **Initialize the database**

   The Prisma migration chain (`prisma/migrations/`) is the single source of truth and is
   reproducible from an empty database (verified: fresh `migrate deploy` + zero schema drift).

   ```bash
   npx prisma migrate deploy          # applies all migrations (schema + RLS + immutability triggers)
   npm run prisma:generate            # generate the Prisma client
   ```

   > The legacy `database/schema.sql` + `database/migrations/` + `database/seed.sql` tree was
   > **removed in cycle 5** (2026-12-21). `npx prisma migrate deploy` is the single path;
   > deleted files remain recoverable from git history. See `database/DEPRECATED.md` and
   > `audit-reports/phase0-2026-12/02-database.md`.

   **Row-Level Security:** migration `20261221200000_enforce_rls_tenant_isolation` enables RLS on
   all tenant tables. For it to take effect the app must connect as a **non-superuser** role —
   create it with `psql "$DATABASE_URL" -f prisma/rls_app_role.sql` and follow the staged rollout
   in `audit-reports/phase0-2026-12/03-security.md` §5.

   **Demo data (development only — never production):** `npm run seed`. Demo accounts use a fixed
   password and must be rotated/removed before any real use.

4. **Run**

   ```bash
   npm run dev:backend    # http://localhost:4000/api/v1
   npm run dev:frontend   # http://localhost:3000
   ```

   > ⚠️ **Development only.** After `npm run seed`, demo logins exist for each role
   > (`superadmin@`, `clinic_owner@`, `doctor@`, `nurse@`, `receptionist@`, `lab@`,
   > `accountant@`, `patient@` — all `@kartela.al`) with a shared placeholder password.
   > **Never use these in production**; rotate or remove seeded accounts before going live
   > (see `audit-reports/phase0-2026-12/03-security.md` SEC-04).

## Docker Compose

```bash
cp .env.example .env   # fill in secrets
docker compose up --build
```

Services: Postgres (5432), Redis (6379), backend (4000), frontend (3000).

## Production Deployment (VPS)

> ⚠️ **Before deploying:** Read `PRODUCTION_READINESS.md` for the full security audit and checklist.

### Quick Deploy

```bash
# 1. On your VPS, run the setup script (once)
chmod +x scripts/setup-vps.sh
sudo ./scripts/setup-vps.sh

# 2. Deploy the application
chmod +x deploy.sh
./deploy.sh
```

The `deploy.sh` script will:
- Generate strong secrets
- Build Docker images
- Start all services
- Run database migrations
- Seed demo accounts
- Check service health

### Manual Steps

1. **Configure DNS** — Point `kartela.al` and `api.kartela.al` to your VPS IP
2. **Configure SMTP** — Edit `.env` with your SMTP credentials for email verification
3. **Configure PokPay** — Add payment processor credentials for subscriptions
4. **Set up firewall** — `sudo ufw allow 22,80,443 && sudo ufw enable`
5. **Set up backups** — `scripts/backup.sh` runs automatically via cron at 2:00 AM

## Scripts (root)

| Command | Description |
|---------|-------------|
| `npm run build` | Build backend + frontend |
| `npm run dev:backend` | NestJS watch mode |
| `npm run dev:frontend` | Next.js dev server |
| `npm test` | Backend unit tests |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Run Prisma migrations (dev) |
| `npm run db:seed` | Load demo seed data (alias of `npm run seed`; Prisma/TS seeder) |
| `npm run seed` | Seed demo accounts via Prisma |
| `npm run deploy` | Run production deploy script |
| `npm run test:e2e` | Playwright e2e (smoke) |
| `bash scripts/test-rls.sh` | RLS tenant-isolation + immutability suite (needs `SUPERUSER_URL`) |
| `node scripts/check-i18n.mjs` | en/sq locale parity + missing-key gate |

## Project layout

```
backend/     NestJS API modules (auth, patients, EMR, labs, billing, …)
frontend/    Next.js App Router dashboard (sq/en i18n)
prisma/      Prisma schema + migrations (single source of truth) + rls_app_role.sql
tests/rls/   RLS tenant-isolation + immutability trigger test SQL
audit-reports/  Phase 0 audit + remediation reports (start: phase0-2026-12/00-CONSOLIDATED-PLAN.md)
database/    DEPRECATED.md marker only (legacy SQL tree removed in cycle 5)
docker/      Dockerfiles and Caddy config
scripts/     VPS setup, backup, deployment, RLS test runner
docs/        Architecture, API design, product specs, deployment guides
```

## API

- Base URL: `http://localhost:4000/api/v1`
- Health: `GET /health/live`, `GET /health/ready`
- Auth: JWT access token + HttpOnly refresh cookie
- Register: `POST /auth/register` (auto-login with tokens)
- Password reset: `POST /auth/forgot-password` → `POST /auth/reset-password`
- Change password (authenticated): `POST /auth/change-password`

See `docs/api_design.md` for endpoint contracts.

## Integration status

Production Albanian integrations (DPT fiscalization, AKSHI PKI) ship as **stubs** by default. Check `GET /integrations/status` or set env vars documented in `.env.example` before going live.

## Documentation

- [Phase 0 consolidated plan](audit-reports/phase0-2026-12/00-CONSOLIDATED-PLAN.md) — current state, roadmap, risk register
- [Security audit](audit-reports/phase0-2026-12/03-security.md) — findings + RLS production rollout gates
- [Production Readiness Audit](PRODUCTION_READINESS.md)
- [Architecture](docs/architecture.md)
- [Product specs](docs/product_specs.md)
- New core docs: [Database](docs/DATABASE.md) · [Security](docs/SECURITY.md) · [Decision log](docs/DECISIONS.md) · [Incident response](docs/INCIDENT_RESPONSE.md)
- [VPS deployment](docs/vps_deployment.md)
- [AWS / EKS scaling](docs/deployment_and_scaling.md)

## License

Private / UNLICENSED
