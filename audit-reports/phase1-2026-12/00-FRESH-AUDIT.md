# Kartela.al — Phase 1 Entry Audit (independent re-verification)

**Date:** 2026-12-21 (Europe/Budapest) · **Branch:** `phase0-audit-2026-12` @ `912c3d2` (26 commits ahead of local `main`; remote `origin/main` `4e9cea9`) · **Scope:** whole repository — backend, frontend, Prisma/RLS, CI/CD, deploy/ops, tests, documentation/product.

**Auditor:** lead + eight parallel read-only agents (backend security, backend functional, frontend, database/RLS, CI/CD/ops, QA, docs/product, live E2E). Leads re-ran the highest-impact claims directly and reproduced the critical defects live. No tracked source was edited during the audit; the working tree was restored to clean. This report is the only new repository artifact.

---

## 0. Bottom line

> **NO — this project needs substantial more work before launch. The claim in `docs/PHASE1_LAUNCH_READINESS.md` that it is "CODE-READY" and "nothing blocks on code" is not supported by the evidence.**

The foundation is real: 1,004/1,004 unit tests pass, backend and frontend production builds succeed, TypeScript passes, i18n is 1,829/1,829 keys with strict parity, all 25 migrations apply cleanly with zero drift, and the RLS/immutability SQL works when exercised as the non-superuser role. Those results are genuine but **narrow**: almost all backend tests mock Prisma and bypass the guards, so they do not exercise the database triggers, the guard chain, the query-validation pipe, or the production Compose/CI wiring — exactly where the blockers are.

What is actually wrong today:

1. **Signed prescriptions cannot be finalized or amended through the API.** A `BEFORE UPDATE` trigger returns `OLD` for every row, turning every UPDATE into a silent no-op. Live: `POST /prescriptions/:id/finalize` returned **200 with `prescription_status: "DRAFT"`** and `signed_at: null`; the row stayed `DRAFT` in PostgreSQL. The two `FINALIZED` rows in the demo data were inserted directly by the seed. The core clinical/legal invariant is broken.
2. **A PATIENT account sees the whole tenant's PHI.** Authorization checks are all skipped when `user.patient_id` is null; the seeded `patient@kartela.al` has `patient_id: null`; no API links patients. Live: that patient read every other patient, their SOAP notes, appointments, invoices and invoice PDFs with HTTP 200. This is a full-tenant PHI breach, not a theoretical one.
3. **Refunds can exceed the amount paid.** The prior-refund filter checks `typeof amount === 'number'` against Prisma `Decimal` objects, so prior refunds are never counted; repeated partial refunds are not capped; the read/write is not transactional. The unit test supplies plain numbers and passes.
4. **A fresh production stack cannot start.** `docker-compose.prod.yml:5` runs `postgres:16-alpine` as `user: "999:999"`; that image's `postgres` user is **UID 70**. Reproduced: `initdb` fails (`could not look up effective user ID 999: user does not exist`); UID 70 with `--cap-drop ALL` succeeds.
5. **The platform-admin control plane is unusable end-to-end.** Live: `POST /api/v1/admin/auth/login` → **401 "No admin token provided"** because a class-level guard demands the token that login is supposed to issue. Behind that, the CSRF bypass checks the wrong metadata key (`is_public` vs `isPublic`), the frontend never sends a CSRF token, the frontend middleware requires a cookie nothing sets (`adminSession`), the admin cookie domain is hardcoded, and the admin seed script is broken under Prisma 7. There is no way to create tenants, users, plans or subscriptions.
6. **A fresh production database has no subscription plans and every self-registered clinic gets PRO free.** No migration inserts `Plan` rows; the `single_plan_pro` migration only `UPDATE`s rows that never exist. The demo seeder creates five plans (all priced 0, all features on) but `deploy.sh` skips it by default. `SubscriptionGuard` resolves plans by name and ignores subscription status/expiry; registration hardcodes `subscription_plan: 'PRO'`. Payment credentials (`POKPAY_*`) are not passed by Compose and are written as literal placeholders by `deploy.sh`.
7. **RLS is not active by default, and the rollout tooling cannot be followed as written.** `deploy.sh` connects as the superuser `kartela`, so RLS is inert until a manual cutover. `scripts/test-rls.sh` cannot create its own database (CI's `rls-isolation` job will fail even after CI is restored); the role SQL stores the password with literal quotes while callers use the raw password; `rls-rollout.sh` runs the test against the target cluster (rotating the live app-role password) and only warns when probes fail. Global tables (`tenants`, `plans`, `platform_admins`, `_prisma_migrations`) have no RLS while `kartela_app` has full DML; DB probes showed the app role can `INSERT` a platform admin and rewrite tenants.
8. **The repo is public and the old Redis password is still in the current tracked tree** — not only in history: `audit-reports/DEVOPS_INFRASTRUCTURE_AUDIT_2026-06-27.md:28` and `audit-reports/phase0-2026-12/06-operations.md:71` print it verbatim (redacted here). The credential-rotation sign-off is blank.
9. **The domain/TLS/deploy configuration contradicts itself and does not produce a working deployment.** `deploy.sh` writes `APP_DOMAIN=app.kartela.al`, which is then used as the cookie `Domain` by an API on `api.kartela.al`; browsers reject sibling-domain cookies, so the generated production config cannot log users in. Caddy is HTTP-only (`auto_https off`, `:80`) while the docs require Cloudflare "Full (strict)"; workflows health-check `https://kartela.al`, `healthcheck.sh` assumes `kartela.al`, `setup-vps.sh`/README use `app.kartela.al`. Live probes: `app.kartela.al` → 525, `api.kartela.al/api/v1/health/*` → 404, `kartela.al` → 307 to an unrelated-looking `/sq-AL` app.
10. **CI is down for an account-level reason, and even when fixed the gates are not trustworthy.** GitHub job annotations say: *"The job was not started because your account is locked due to a billing issue."* Every inspected run fails at job-init (0 steps); June 29 runs already failed on payments. Separately, the RLS job is broken by design, the pre-deploy backup step is dead code (`ps | grep running` never matches "Up"), deploy runs migrations after switching traffic and does not depend on the E2E/RLS/i18n gates, and the "e2e 23/23" claim hides a third failing suite (20 tests never run).

**Verdict: not release-ready.** Code, configuration, CI/account, security/credential, legal/privacy and production cutover all still have work. The remainder is bounded and mostly known; §7 orders it.

---

## 1. What is genuinely verified and should not regress

| Area | Verified state |
|---|---|
| Backend unit tests | **1,004/1,004** pass, 68 suites, 0 skipped, ~53–67 s. 51.7% statement coverage; no threshold. |
| Backend build | `nest build` clean. |
| Frontend build | `next build` clean (Next 16.2.9), 65 static pages; warnings: `middleware` convention deprecated, stale caniuse-lite. TypeScript `--noEmit` clean. |
| i18n | `check-i18n.mjs --strict` exit 0; en = sq = **1,829 keys**, 0 used-but-missing. Two dynamic fallbacks remain. |
| Playwright journeys (local) | **7/7 pass**, independently re-run 3x on 2026-12-21 (fresh DB and repeated runs; 36.8 s / 22.4 s / 22.8 s); UI login journey passes; no flake. Happy path only; CI has never run them. |
| Database chain | Fresh PG16: **25/25 migrations** apply; `migrate status` clean; zero drift vs `schema.prisma`; 54 tables = 53 models + `_prisma_migrations`. |
| RLS SQL (when connected as `kartela_app`) | **48/48** `tenant_id` tables have ENABLE + FORCE + a policy; isolation 12/12; immutability 7/7; dynamic check 48/48 fail closed without tenant context; cross-tenant INSERT blocked; `kartela_app` is NOSUPERUSER/NOBYPASSRLS and cannot DDL/`SET ROLE postgres`. |
| SOAP sign/amend | Sign uses status-conditional update; trigger blocks DELETE and clinical UPDATE on SIGNED rows, permits metadata-only amendment stamps; amendment history append-only at the application layer. |
| Audit append-only | `audit_logs` has SELECT/INSERT policies and bypass-only DELETE; no UPDATE policy. |
| Booking cancellation token | Stateless HMAC, timing-safe, bound to appointment+tenant, TTL, generic errors, tenant active check. |
| Cron/PokPay fail-closed | Cron secret fails closed and compares timing-safely; webhook refuses without secret/signature and without Redis idempotency. |
| Auth fundamentals | bcrypt(12), lockout, TOTP MFA (AES-256-GCM secret, hashed recovery codes), refresh rotation, HttpOnly cookies, refresh/reset tokens hashed at rest, JWT role/tenant/patient re-read from DB. |
| Frontend security | HttpOnly cookie auth (no tokens in localStorage), per-request CSP nonce with no `unsafe-inline` scripts, HSTS/XFO/nosniff/referrer headers, DOMPurify for blog/help, no `dangerouslySetInnerHTML` on user data. |
| FHIR/EMR | 12 read resources + 5 writes; validation discipline; EMR/template/odontogram/merge implementations exist and are partly strong. |
| Tests hygiene | 0 skipped/todo/only; 68 specs; 8+ hours of agent review found no SQL injection (`$queryRaw` parameterized, no `$queryRawUnsafe`). |

**Important caveat about the green suite:** 63/68 specs use mocked Prisma; `admin.controller.spec.ts` overrides `PlatformAdminGuard` with `canActivate: () => true`; no spec covers `csrf.guard.ts` or `platform-admin.guard.ts`; `jwt-auth.guard.ts` and `subscription.guard.ts` have 0% coverage; there are no controller-level tests through the global ValidationPipe; and no DB-backed tests of the prescription trigger. `emr.service.spec.ts` mocks `updateMany`, so the SOAP `diagnoses` failure is invisible; the FHIR spec even encodes an incorrect duration expectation. **1,004 green tests are not release evidence.**

---

## 2. Release blockers (must fix before any clinical/financial use)

### B1 — Signed prescription lifecycle is a silent no-op (Critical, clinical/legal)

- **Trigger:** `prisma/migrations/20261221400000_freeze_finalized_prescriptions/migration.sql:33-47` returns `OLD` for every row (both the bypass branch and the normal path) in a `BEFORE UPDATE OR DELETE` trigger. PostgreSQL treats `RETURN OLD` from a `BEFORE UPDATE` trigger as "skip the update".
- **Live proof** on the local seeded stack:
  - `POST /api/v1/prescriptions/a11eb4cd-…-050000000003/finalize` → **HTTP 200**, response `prescription_status: "DRAFT"`, `signed_at: null`, `digital_signature: null`.
  - DB before/after: `DRAFT|null` → `DRAFT|null`.
  - Direct SQL `UPDATE … SET prescription_status='FINALIZED', signed_at=NOW()` returns `UPDATE 1` but the row stays `DRAFT|null`.
- **Consequences:** finalization, cancellation (`is_cancelled`), and edits never persist; item edits can persist while the re-signature update does not, leaving `digital_signature` bound to old items; the freeze never arms. The two `FINALIZED` demo prescriptions were inserted by the seeder, masking the failure.
- **Why tests miss it:** `prescription.service.spec.ts` mocks `invoice`/`updateMany`; `tests/rls/03_immutability_triggers.sql` only tests the *blocking* path for rows that are already FINALIZED.
- **Fix:** return `NEW` on UPDATE and `OLD` only on DELETE; keep the bypass escape hatch only for maintenance and make it `RETURN NEW` on UPDATE; add a real-PostgreSQL e2e that creates → finalizes → reads back → attempts edit → cancels; verify the seeded FINALIZED rows are legitimate or re-create them through the API.

### B2 — PATIENT role fails open; full-tenant PHI disclosure (Critical, security/PHI)

- **Cause:** every PATIENT ownership check is written `user?.role === 'PATIENT' && user?.patient_id && …`. When `patient_id` is null, the check is skipped and the tenant-wide filter remains. Examples: `patient.service.ts:65-67,106,389`; `appointment.service.ts:85-87,147`; `emr.service.ts:99,133`; `prescription.service.ts:112,162`; `billing.service.ts:327,461`; `lab.service.ts:76,128`; `document.service.ts:224`; `medication.service.ts:206,346`; odontogram/allergy/imaging similarly.
- **Why an unlinked PATIENT is the normal case:** the demo seed creates `patient@kartela.al` with role PATIENT and **no `patient_id`** (`backend/scripts/seed-demo-accounts.ts:73-79`); `User.patient_id` is never written by user creation (`user.service.ts:32-43`, `admin.service.ts:319-329`, `auth.service.ts:82-92`); the login response omits `patient_id` (`auth.service.ts:266-277`) and the frontend session store strips it (`use-session-store.ts:4-11,45-52`).
- **Live proof** as `patient@kartela.al` (`/auth/me` → `patient_id: null`):

  | Request | Result |
  |---|---|
  | `GET /patients?limit=5` | **200** — other patients' names, DOB, national ID, phone, address |
  | `GET /patients/<other-id>` | **200** — full record |
  | `GET /emr/soap/patient/<other-id>` | **200** — SOAP notes |
  | `GET /appointments/<other-id>` | **200** |
  | `GET /billing/invoices/<other-id>` | **200** |
  | `GET /billing/invoices/<other-id>/pdf` | **200 `application/pdf`** |

- **Fix:** fail closed centrally — if `role === PATIENT && (!patient_id || patient_id !== target)` return 404 (not 400). Backfill/link PATIENT users; expose `patient_id` in login + session store; add null-`patient_id` tests for every patient-scoped endpoint; ensure patient accounts cannot be created without a link.

### B3 — Refund cap is bypassed; over-refunds possible (Critical, financial)

- **Cause:** `billing.service.ts:1140-1142` counts prior refunds with `typeof p?.amount === 'number' && p.amount < 0`. Prisma returns `Decimal` objects (`typeof === 'object'`), so the prior-refund total is always 0 and `refundableAmount` is always `grand_total`. Partial refunds leave the invoice `PAID`. There is no row lock/conditional status guard around the read → payment insert → status update.
- **Impact:** pay 100, partial-refund 40 twice (still `PAID`), then refund 100 → **180 refunded**; concurrent requests can also over-refund. Refund is the only ledger action for money-out; this is a financial control failure.
- **Why tests miss it:** `billing.service.spec.ts:589-594` supplies plain JS numbers; there is no real-DB test.
- **Fix:** `Number(p.amount) < 0`; perform the read + negative payment + status change in a single transaction with a status/version guard; add a real-DB test that refunds twice.

### B4 — Fresh production Compose cannot start PostgreSQL (Critical, deploy)

- `docker-compose.prod.yml:5` sets `user: "999:999"`; `postgres:16-alpine`'s `postgres` user is **UID/GID 70**, and `cap_drop: ALL` removes `CHOWN`. Reproduced:
  - `docker run --rm --user 999:999 --cap-drop ALL --entrypoint initdb postgres:16-alpine -D /tmp/pgtest` → `initdb: could not look up effective user ID 999: user does not exist`.
  - The same command as `--user 70:70` succeeds.
- The same base image is used by the e2e/perf workflows only as a *service container* (no `user:` override), so CI would not catch this.
- **Fix:** use `user: "70:70"` or a deliberate compatible image; verify a fresh `docker compose -f docker-compose.prod.yml up` on a clean volume.

### B5 — Platform-admin API and console are dead (Critical, operability)

- **Backend login deadlock:** `admin.controller.ts:17-18` applies `@UseGuards(PlatformAdminGuard, CsrfGuard)` at class level. `PlatformAdminGuard` (`guards/platform-admin.guard.ts:14-21`) has no `@Public` bypass and requires `adminAccessToken`; `@Public()` on `login` (`:38-39`) is ignored by it. Live: `POST /admin/auth/login` → **401 "No admin token provided"** before any DB lookup.
- **CSRF bypass never fires:** `csrf.guard.ts:25` reads `Reflect.getMetadata('is_public', …)`; `@Public()` sets `'isPublic'` (`common/decorators/public.decorator.ts:3-4`). Live: login with a valid admin cookie but no CSRF → 401 "CSRF token missing"; logout likewise.
- **Bootstrap path:** `admin@kartela.al` is not seeded (`platform_admins=0`); the documented `backend/scripts/create-platform-admin.ts:4` uses bare `new PrismaClient()` and fails under Prisma 7 (no driver adapter); it also defaults to `AdminPass123!` (`:7`).
- **Frontend:** `admin-api-client.ts` never fetches `/admin/csrf-token` or sends `X-CSRF-TOKEN`, so every mutation would 401 even after login. `frontend/src/middleware.ts:70-92` requires a JSON `adminSession` cookie that no code sets (`grep` → only middleware + docs), so `/admin` always 307s to `/admin/login`. Live on built frontend: `/admin` → 307, `/admin/login` → 200; backend log shows `/admin/auth/login` 401.
- **Cookie domain:** hardcoded `domain: 'kartela.al'` (`admin.controller.ts:48,61`) breaks localhost and any non-`kartela.al` host; `ADMIN_JWT_COOKIE_DOMAIN` is never read.
- **Tests miss it:** `admin.controller.spec.ts:49-53` overrides `PlatformAdminGuard` with `canActivate: () => true`; guard-chain e2e only tests GETs with an already-valid cookie; no login/CSRF/middleware tests.
- **Fix:** separate `AdminAuthController` (or make both guards honor `@Public` using `IS_PUBLIC_KEY`); fix the CSRF key; make cookie domain configurable; add CSRF interceptor/fetch in `admin-api-client.ts`; remove or implement `adminSession`; fix `create-platform-admin.ts` adapter construction and remove the default password; add live API + Playwright admin-login→mutation tests.

### B6 — Production plan catalog, entitlements and payments are broken (Critical, business)

- **No plans exist on a fresh DB.** No migration inserts `Plan` rows; `20250625000002_single_plan_pro/migration.sql:6-21` only `UPDATE`s rows with fixed IDs that never exist. Demo seeder creates five plans (`seed-demo-accounts.ts:125-139`, all features `true`, prices 0). `deploy.sh:176-185` skips the demo seed by default, so production has zero plans.
- **Effect:** `SubscriptionGuard` resolves the tenant's `Plan` by name (`subscription.guard.ts:35-57`); with no plan row, every `@RequireFeature` route returns 403 ("Subscription plan not found") — billing, lab, imaging, telemedicine, AI. Registration's plan step shows the empty state (`register/page.tsx:292-297`), and there is no way to create a plan because the admin portal is dead (B5).
- **Paywall bypass (independent of plan rows):** `auth.service.ts:68-80` and `google-auth.service.ts:81` create tenants with `subscription_plan: 'PRO'`; `SubscriptionGuard` only checks `plan.features`, never a `Subscription` row's status/period. Any self-registered clinic keeps PRO features for free. The seeded `ALL_FEATURES` enables all five gated features.
- **Registration rejects every paid plan:** the frontend always sends `plan_id` (`register/page.tsx:163-167`); backend rejects any `amount > 0` (`auth.service.ts:98-107`). If only the PRO plan (4,990 ALL) existed, the UI could never register; if no plans exist, it cannot proceed at all. Only the all-free demo seed makes local registration work.
- **PokPay cannot work in Compose:** configuration reads `POKPAY_KEY_ID/KEY_SECRET/MERCHANT_ID/ENV` and `POKPAY_WEBHOOK_SECRET` (`configuration.ts:49-56`, `env-validation.service.ts:37-44`, `webhook.controller.ts:19`), but `docker-compose.prod.yml:85-112` passes none of them; `deploy.sh:110-114` writes literal `${POKPAY_KEY_ID:-}` placeholders (and `.env` files are not shell-expanded); root `.env.example` only has `POKPAY_WEBHOOK_SECRET`; `backend/.env.example:45` documents `POKPAY_API_KEY`, which the code never reads.
- **Fix:** add a production-safe plan-catalog migration/seed (separate from demo accounts); default new tenants to FREE; gate on an ACTIVE/trial subscription with expiry and a continuity policy; remove self-registration's paid-plan rejection once real checkout exists; pass all `POKPAY_*` through Compose and generate real placeholders; add subscription lifecycle tests.

### B7 — RLS is inert in the deploy path, and the rollout tooling is broken (Critical, security)

- **Not enforced by default:** `deploy.sh:76` writes `DATABASE_URL=postgresql://kartela:…`, `deploy.sh:121` sets `POSTGRES_USER=kartela`. The official image creates `kartela` as **superuser**; superusers bypass RLS even with FORCE. The §6 manual cutover in `docs/RLS_ROLLOUT.md` is not automated and is not part of `deploy.sh`. Live DB confirms: 48/48 tenant tables have policies, but the app role is not in use until someone performs the manual step.
- **`scripts/test-rls.sh` cannot run as written.** It builds `OWNER_URL` with the future test DB name (`:19-25`) and then runs `CREATE DATABASE` **through that URL** (`:41`) → `FATAL: database "rls_test_…" does not exist`. Cleanup (`:36`) connects to the test DB to `DROP DATABASE`, which always fails and is swallowed. The CI `rls-isolation` job (`ci-cd.yml:110`) and `rls-rollout.sh:198` therefore fail even after billing is fixed. The correct admin-vs-test URL split already exists in `restore-drill.sh:113-132`.
- **Password quoting bug:** `prisma/rls_app_role.sql:22` uses `PASSWORD :'app_db_password'` (which SQL-quotes the value), while every caller pre-wraps the value in single quotes (`rls-rollout.sh:163-165`, `test-rls.sh:47`, docs). The stored password contains literal single quotes, while the app URL uses the raw password → SCRAM auth fails. `rls-rollout.sh` only warns on probe failure and then prints SUCCESS (`:210-224,228-250`).
- **Cluster-wide password rotation:** `rls-rollout.sh:197-198` runs `test-rls.sh` against the target server; `rls_app_role.sql` executes `ALTER ROLE kartela_app LOGIN PASSWORD` cluster-wide. Running the suite against a shared server resets the live app-role password. (Latent behind the broken test script, but exposed as soon as that is fixed.)
- **Global tables unprotected:** `tenants`, `plans`, `platform_admins`, `_prisma_migrations` (plus `blog_posts`, `help_articles`) have no RLS, and `rls_app_role.sql:32-33` grants DML on **all** tables. DB probes as `kartela_app` with no tenant context: `SELECT count(*) FROM tenants` → all; `UPDATE tenants` → 1; `INSERT INTO platform_admins` → 1; `DELETE FROM _prisma_migrations` → 1. The app role can take over the platform plane through any SQL-execution bug.
- **Cross-tenant FKs not enforced:** the tenant-match trigger (`20261221600000…:28-41,75-83`) covers only 4 relations. DB proof: a tenant-A appointment referencing a tenant-B patient was accepted; deleting the tenant-B patient then cascade-deleted the tenant-A appointment (RI bypasses RLS). The docs' "DB-level cross-tenant rejection" overclaims.
- **"Append-only" clinical histories are mutable:** `docs/DATABASE.md:88` calls `OdontogramHistory`, `PrescriptionAudit`, `AppointmentStatusHistory`, `InventoryMovement` (and `SOAPNoteAmendment`) append-only; only `audit_logs` has DB enforcement. As `kartela_app` in tenant A, UPDATE/DELETE succeeded on all five (rows removed / `amendment_reason` tampered).
- **Runbook drift:** `RLS_ROLLOUT.md:210-212` expects 38 RLS tables / 37 tenant policies; actual is **48 / 47** (+3 audit policies). Probes use non-existent columns (`patients.first_name`) and expect the wrong SQLSTATE; old "10 migrations", "deploy.sh can't migrate as owner", and DB-102 claims are stale. `scripts/rls-rollout.sh` gate accepts `>=38`/`>=37`, so a new unprotected table would pass.
- **Fix:** correct the SQL/URL/password handling; do not rotate the live role password from a test; make rollout fail closed; restrict grants (revoke DML on `platform_admins`, `tenants`, `_prisma_migrations`, write access on `plans`/content); add RLS or a separate role for the platform plane; enforce the remaining 57 FKs or triggers; add DB immutability triggers for the five history tables; update counts/probes and add a generated all-tenant-tables coverage assertion.

### B8 — Public repo still contains the Redis credential in the current tree (Critical, credential exposure)

- The repository is **public** (`visibility=public`, verified via API/HTML).
- The old Redis password (44 chars; SHA-256 prefix `96689822…`) is printed verbatim in **current HEAD** at `audit-reports/DEVOPS_INFRASTRUCTURE_AUDIT_2026-06-27.md:28` and `audit-reports/phase0-2026-12/06-operations.md:71` (value redacted here), and in history commit `ac105c8:docker/redis.conf`. The second file asserts "the current working tree is clean" in the same section.
- `docs/CREDENTIAL_ROTATION.md:248-259` sign-off is blank; the launch checklist still lists rotation as pending.
- **Fix now:** rotate Redis and any other values from that commit (JWT/refresh/webhook secrets if real), redact the two reports from HEAD and history (or make the repo private first and rewrite), and complete the rotation sheet. Do not treat this as "history only".

### B9 — Domain/TLS/cookie/deploy configuration is internally contradictory (Critical/High, deploy)

- **Cookie-domain mismatch:** `deploy.sh:81,124` writes `FRONTEND_ORIGIN=https://app.kartela.al` and `APP_DOMAIN=app.kartela.al`; auth cookies set `domain: APP_DOMAIN` (`auth.controller.ts:237`). The API is on `api.kartela.al`, so browsers reject `Domain=app.kartela.al` as a sibling — **the deploy.sh-generated production config cannot authenticate**. The root `.env.example:63` uses `APP_DOMAIN=kartela.al` (which would work for both subdomains); workflows, `healthcheck.sh`, and docs use `kartela.al`.
- **TLS mismatch:** `docker/Caddyfile:2,6` sets `auto_https off` and only listens on `:80`; Compose still publishes `443:443`. Docs require Cloudflare "Full (strict)" (`deployment_and_scaling.md:60-64`), which cannot work against a plaintext origin. `app.kartela.al` returned **525** in live probes; `kartela.al` served a 307 to `/sq-AL` from a different-looking app; `api.kartela.al/api/v1/health/live` returned **404** with a different error shape. The public domain/routing is not in place.
- **Build-time URL mismatch:** `.env.example:57` sets `NEXT_PUBLIC_API_URL=https://api.kartela.al` (no `/api/v1`); every client uses it as a base URL and appends `/auth/...`, so a self-hosted build from the template breaks all API calls. `deploy.sh:117` and CI use `/api/v1`.
- **CORS/health mismatch:** `deploy.sh` sets `FRONTEND_ORIGIN=https://app.kartela.al`; CI deploy health-checks `https://kartela.al` (`ci-cd.yml:223-224`); `healthcheck.sh:6-7` assumes `kartela.al`.
- **Fix:** pick one canonical host (recommend `kartela.al`, matching `.env.example`, k8s and workflows, or `app.kartela.al` everywhere), set the auth cookie domain to the registrable parent (`.kartela.al`) independently of the public app URL, make Caddy serve valid HTTPS or document Cloudflare Flexible/Tunnel explicitly, update every template/workflow/healthcheck, and verify a real browser login + cookie jar on the target host.

---

## 3. High-priority defects

### H1 — Global query-validation trap breaks documented filters (verified live; affects several pages)

Whole-object `@Query() pagination?: PaginationDto` combined with separate `@Query('field')` bindings and the global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` rejects the named filters as unknown properties. This is the same root cause as the cycle-12 patient-search bug; only `patient.controller.ts` was fixed. Live, as clinic owner:

| Request | Status / error |
|---|---|
| `/appointments?from=…&limit=3` | **400** `property from should not exist` |
| `/appointments?startDate=…&endDate=…&doctorId=…` | **400** properties `startDate`, `endDate`, `doctorId` should not exist |
| `/billing/invoices?status=ISSUED&limit=20` | **400** `property status should not exist` |
| `/inventory/items?search=test&page=1&limit=20` | **400** `property search should not exist` |
| `/imaging?modality=CT&status=ORDERED&page=1&limit=20` | **400** `modality`, `status` should not exist |
| `/labs/orders?patientId=<uuid>` | **400** `property patientId should not exist` |
| `/notifications?unread=true&limit=20` | **400** `property unread should not exist` |
| `/patients?search=a&limit=5` (fixed) | 200 |

Affected controllers: `appointment.controller.ts:34-37`, `billing.controller.ts:88`, `inventory.controller.ts:62-64,144-145`, `imaging.controller.ts:45-48`, `lab.controller.ts:41-42`, `notification.controller.ts:19-20`; also `prescriptions?patient_id=` from `doctor-workspace.tsx:74` (the controller has only a DTO, no `patient_id`). User impact: patient portal (both calls 400), doctor workspace Prescriptions/Labs tabs silently empty (empty `catch`), imaging filters, inventory search/category filter, appointment filters, notification unread filter. No controller-level test exercises these through the pipe.

**Fix:** create per-endpoint query DTOs extending `PaginationDto` with the filter fields (and actually use them in the service), or bind every query param explicitly and parse page/limit with bounds as the patient controller now does. Add supertest coverage for each filter.

### H2 — Patient portal is non-functional even after H1 (verified live)

- Calls `/appointments?from=…` and `/billing/invoices?status=…` → 400 (H1); both are in one `try`, so the page shows only the error state (`patient-portal/page.tsx:84-116`).
- Reads `user.patient_id` (`:65`), but the login response omits it (`auth.service.ts:270-277`) and `useSessionStore.hydrate` strips it (`use-session-store.ts:4-11,45-52`); profile, visits and odontogram never load.
- Dead navigation: `page.tsx:385` sends patients to `/dashboard/contact`, which does not exist (only public `/contact`).
- Entire portal is hardcoded Albanian (0 `t()` calls), including for English users.

### H3 — SOAP update with diagnoses always 500s (verified live)

- `PATCH /api/v1/emr/soap/<id>` with `diagnoses` → **HTTP 500**. `emr.service.ts:224-235` deletes existing diagnoses then passes nested `diagnoses: { create: … }` to `sOAPNote.updateMany` (`:262-265`); Prisma `updateMany` does not accept relation writes and throws `Unknown argument 'diagnoses'`.
- In the normal request path, `TenantInterceptor` wraps the handler in a transaction, so the `deleteMany` is rolled back; live before/after diagnosis counts stayed 1 (no data loss in the HTTP path). The edit is still impossible. Called outside the request transaction, the delete would commit before the 500.
- **Fix:** update scalar columns with `updateMany`, then replace diagnoses with create/delete inside the same transaction (or use `update` with supported nested writes); add a DB-backed test; verify the DTO still accepts `diagnoses`.

### H4 — Booking and availability logic undermines scheduling integrity

- `AvailabilityService.getAvailableSlots` (`availability.service.ts:208-235`) builds `new Date("HH:MM")` → `Invalid Date`; every overlap comparison is false, so **`GET /availability/slots` always returns the full schedule** regardless of bookings/time-off. Time-off uses `slotStart < offEnd` with date-only `end_date = 00:00Z` (`:293-302`), so the end day is never blocked and a single-day time-off blocks nothing. No availability spec exists.
- Public booking (`booking.service.ts:361-399`) checks only exact `scheduled_at` equality; it does not use availability, schedules, time-off or breaks, accepts any active user as "doctor", and can create overlapping or out-of-hours appointments. It matches an existing patient by `OR [national_id, phone, full_name]` — a new patient with a common full name can be silently attached to another patient's chart; otherwise it fabricates `date_of_birth: 1990-01-01` and `gender: UNKNOWN`.
- Public booking UI sends a naive local datetime while the server parses in server timezone; the displayed slot can differ by 1–2 hours. Blank optional email is sent as `''` and fails `@IsEmail`; the "optional" email is effectively required. Cancellation tokens are stored in `localStorage` but never read and there is no manage/cancel route; cancel is only available on the success screen, one click, no confirmation. `API_URL` fallback points at production.
- `PATCH /appointments/:id` writes `status` directly, bypassing the transition state machine and `AppointmentStatusHistory`; rescheduling checks overlap only, not availability; `DELETE /appointments/:id` hard-deletes and `SOAPNote.appointment` cascades, so deleting an appointment erases DRAFT SOAP notes (and 500s on SIGNED notes). `doctor-workspace`/public flows depend on these.
- **Fix:** make slot computation use real Date instants in the clinic timezone; enforce schedule/time-off/break/overlap and a real DOCTOR role check for public booking; require identity verification before linking an existing patient; store/read the cancellation token in a manage page; route status changes through the state machine; block appointment deletion when clinical notes exist or soft-delete.

### H5 — Notifications and reminders fail in production execution paths

- Request handlers call `void this.notify…` after creating records (`billing.service.ts:126`, `prescription.service.ts:101`, `appointment.service.ts:59`). `TenantInterceptor` wraps the request in a transaction that has committed by the time the detached promise runs; `NotificationService.create` first awaits `runWithoutRls` and then uses `this.prisma.client.notification.create` (`notification.service.ts:67-90`), which resolves to the now-closed request transaction (`P2028 "Transaction already closed"`) or, in cron, throws "Tenant context not available" in production. Probed live by the functional agent.
- Cron endpoints (`cron.controller.ts:47-75`) are `@Public()` and have no `TenantInterceptor`; `processReminders` calls `notifications.create` and `prisma.client` paths. `sms.sendSms` returns `{status:'FAILED'}` without throwing under the default stub, but `appointment-reminder.service.ts:136-156` increments `sms_sent` and marks `sms_sent=true` regardless; the 24h window marks `email_sent=true` although no email is sent. Failed reminders are never retried.
- `monitor.sh`/scripts probe an unpublished port (below).
- **Fix:** make notification writes tenant-independent (pass `tenantId` through `runWithoutRls`, or use a detached job queue/outbox); use a real outbox/queue for post-commit effects; mark reminders only on success and handle `FAILED`; add a reminder/cron integration test.

### H6 — Other PHI IDORs and input mass-assignment

- **Invoice PDF IDOR (verified live):** `GET /billing/invoices/:id/pdf` allows PATIENT (`billing.controller.ts:144-159`) but calls `generateInvoicePdf(id, tenantId)` with no user; `invoice-pdf.service.ts:58-71` filters only by tenant. Live patient fetched another patient's PDF (200 `application/pdf`). Pass `user` and enforce ownership (or call `findInvoice`).
- **Telemedicine message IDOR:** `POST/GET /telemedicine/:id/messages` allows PATIENT (`telemedicine.controller.ts:74-93`); service checks tenant + session existence only (`telemedicine.service.ts:132-190`), never the session's appointment/patient. Any patient can read/post into any session in the tenant.
- **Consent metadata:** `GET /consent/patient/:patientId` allows PATIENT (`consent.controller.ts:69-76`) and does not pass user; returns type/appointment/IP/timestamps for any patient.
- **Appointment status history:** `GET /appointments/:id/history` allows PATIENT without ownership.
- **Notifications:** `PATCH /notifications/:id/read` looks up `{id, tenant_id}` only and returns title/message/metadata (`notification.service.ts:137-160`); any user in the tenant can read/mark another user's notification. The notification list role set also excludes ACCOUNTANT/LABORATORY_STAFF/SUPER_ADMIN, while the panel polls every 30s and swallows 403s.
- **Patient PATCH mass assignment:** `@Body() dto: Partial<CreatePatientDto>` (`patient.controller.ts:114`) erases to `Object` at runtime, so the global ValidationPipe does not validate it; `patient.service.ts:285-291` spreads the body into `updateMany`. A NURSE/RECEPTIONIST can set `merged_into_patient_id`, `created_at`, `tenant_id`, etc.; with RLS inactive, changing `tenant_id` moves a patient across tenants. Use a concrete `UpdatePatientDto` (`PartialType`) and whitelist fields.
- **Monitoring:** `GET /monitoring/health-detailed` is `@Public()` (`monitoring.controller.ts:17-27`); the service uses `runWithoutRls` to return connection count, DB size and top-10 table names with live row counts (`monitoring.service.ts:42-57`). Remove public access or return only `{status}`; restrict metrics to platform admin.
- **Intake:** `POST /intake/:id/submit` has no `@Roles` so the default-deny RolesGuard returns **403 for every role** — intake submission is impossible. `review` updates by `id` only (no tenant predicate), `create` accepts raw body and any `patient_id`. Add a DTO, roles on submit, and tenant-scoped queries.
- **Recurring:** raw body, no tenant validation of patient/doctor, `deactivate` by id, `generate-upcoming` (SUPER_ADMIN tenant role) sweeps all series. Scope by tenant and make the sweep cron-only.
- **Audit purge:** `POST /audit/retention/purge` is available to any tenant `SUPER_ADMIN` and calls `runWithoutRls` to hard-delete audit logs for **all tenants** (`audit.controller.ts:59-69`, `audit-retention.service.ts:29-68`); stats leak global counts. Move behind platform admin or scope to tenant; never accept arbitrary retention from HTTP.
- **Email token leakage:** `email.service.ts:87-92,122-127` logs full verification/reset URLs (which contain tokens) on failure; SMTP TLS verification is disabled (`:21-23`). Never log tokens; enable certificate validation.
- **MFA:** `POST /auth/mfa/setup` can replace the MFA secret with only an access token (no password/TOTP re-auth); the Redis login limiter is dead code (`recordFailedAttempt`/`clearAttempts` are never called); only an IP rate limit exists. A stolen access token can re-enroll MFA and lock out the user.
- **Google OAuth / email verification:** Google login skips MFA for already-MFA-enabled users (`google-auth.service.ts:50-73,129`) and auto-verifies the tenant email; registration returns tokens before verification and `refreshToken` does not check `tenant.email_verified`, so the login gate can be bypassed indefinitely. `accept_terms` is validated as boolean, not true.
- **Self-registration PRO** (B6) is also a business-logic authorization bypass.

### H7 — Telemedicine is dishonest and unsafe in both directions

- Docs say telemedicine is metadata-only and "no video provider connected" (`docs/SECURITY.md:87`, `docs/DATABASE.md:36`; `integrations.service.ts` labels it so).
- The frontend actually embeds public **`meet.jit.si`** (`frontend/src/components/dashboard/telemedicine-page.tsx:110-162`), joining `session.room_name`; the room is `kartela-<first 8 chars of appointment UUID>` (`telemedicine.service.ts:26-27`) and the 32-byte `token` is never passed to Jitsi or checked. Anyone who learns/guesses an appointment prefix can join a clinical consult; the room is public and unauthenticated.
- In production Caddy strips camera/mic via `Permissions-Policy camera=(), microphone=()` (`docker/Caddyfile:13`), conflicting with `frontend/next.config.js:47-50`; the Jitsi iframe cannot get devices. Combined with B2/H6, a PATIENT account can enumerate appointments and derive room names.
- **Fix:** remove the public Jitsi embed or integrate an authenticated/private provider under a DPA, pass room auth/tokens, fix the Permissions-Policy, align labels and docs; do not present telemedicine as functional until then.

### H8 — CI/CD and ops defects make a safe deploy impossible

- **CI root cause (not code):** GitHub job annotations: *"The job was not started because your account is locked due to a billing issue."* All inspected runs (latest 25) fail at job-init with 0 steps; failures date back to at least June 29 (payment/spending-limit message). This is an **account-owner billing fix**, not a workflow edit. `gh` is unavailable; the API is unauthenticated/rate-limited, so confirmation can only be completed in the GitHub UI.
- **RLS job fails even after billing:** see B7 (`test-rls.sh` cannot create its DB).
- **Pre-deploy backup is dead code:** `ci-cd.yml:199` uses `docker compose ps postgres | grep -q running`; Compose prints `Up …`, never `running`, so it always skips the backup. The files are not named/retained/verified either (`pre-deploy-*` vs `kartela_db_*`).
- **Deploy sequencing is unsafe:** `deploy-vps` `needs: [backend, frontend, docker-build]` omits `rls-isolation` and `i18n-parity`; E2E/perf are separate workflows, so they never gate deploy. `cancel-in-progress: true` can kill an in-flight deploy/migration. `up -d` runs before `prisma migrate deploy`; on migration failure it only prints "restore $BACKUP_FILE" (which was never taken), with no rollback to a previous image, no health retry; `git pull` deploys whatever `main` is at SSH time, not the tested SHA.
- **No approval gate exists:** the workflow names `environment: production`, but GitHub's environments API returns `{"total_count":0,"environments":[]}`. There is no required reviewer, no branch-protection evidence (API requires auth), and auto-deploy runs on every push to `main`; the environment would be auto-created unprotected on first run.
- **Fresh VPS setup cannot complete:** `setup-vps.sh:67-69` creates `/opt/kartela`, `/opt/kartela/scripts`, `/opt/kartela/backups` as root, then instructs `cd /opt/kartela && git clone <repo> .` (`:125`), which refuses a non-empty destination and root-owned dirs. It installs only the backup cron (`:71-79`); reminder/retention/recall/monitor/verify/restore are not scheduled, and the two cron HTTP scripts default to `http://localhost:4000` — a port Compose does not publish (`expose: 4000` only). There is no in-process scheduler and no recall-sweep script.
- **Monitoring alerting is false:** `monitor.sh:70` probes `localhost:4000` (unpublished) → always CRITICAL if scheduled; hardcodes `kartela-*-1`; sends webhook JSON by string interpolation (quotes/newlines break it); exits 0 even when alerting. `healthcheck.sh` uses `curl -k` (TLS verification off), no `-a` for stopped containers, and assumes `kartela.al`, while deploy produces `app.kartela.al`. Neither is installed. `OPERATIONS.md:61` references an external Hermes watchdog that cannot be verified in-repo.
- **Backup/DR claims exceed tooling:** `backup.sh:45` writes plain gzip (no encryption); offsite upload is optional and **exits 0 with only a warning** if no target/CLI (`:65-79`); uploads volume name is hardcoded `kartela_uploads_data` (silently skipped if project name differs); `.env`/compose/Caddyfile are not backed up; retention 14 days; no failure alerting. `verify-backup.sh:5` claims it "restores to a temporary database" but only gzip-checks and greps `CREATE TABLE`; it tests a `COPY`-incompatible `INSERT INTO ... patients` pattern. Only `restore-drill.sh` restores, and it has never been run against production.
- **Supply chain/SSH:** Actions pinned to mutable tags (`actions/checkout@v4`, `setup-node@v4`, `upload-artifact@v4`, `appleboy/ssh-action@v1.2.2`); no top-level `permissions:`; password SSH as `root` with no host-key fingerprint; VPS IP and root user published in `docs/OPERATIONS.md:15` and `PRODUCTION_READINESS.md`. Node 20 base images are past LTS EOL (2026-04-30); backend Dockerfile uses `npm install` not `npm ci`; floating image tags (`node:20-alpine`, `postgres:16-alpine`, `redis:7-alpine`, `caddy:2-alpine`). `frontend/.dockerignore` does not exclude `.env*`.
- **Backend container UID mismatch:** Compose runs backend as `1000:1000` (`docker-compose.prod.yml:67`) while the image creates `nestjs` at UID 1001 and chowns `/app/uploads` to 1001 (`Dockerfile.backend:43-44,57`). A fresh named volume is owned by 1001; UID 1000 cannot write uploads → document uploads fail with EACCES (known since cycle 1, still open).
- **Kubernetes manifests are design sketches, not deployable:** placeholder ECR account `123456789012`, `:latest` with `imagePullPolicy: Always` (rollback re-pulls new image), no Namespace, no Postgres/Redis workloads though `REDIS_URL` points at a service and NetworkPolicies select them, missing `ADMIN_JWT_SECRET`/`CRON_SECRET`/SMTP/PokPay, `readOnlyRootFilesystem` without uploads/tmp, migration CronJob `cd /app/backend` (image WORKDIR is `/usr/src/app`), same DB URL as app (superuser vs app-role cutover), ingress CSP with `unsafe-inline`/`unsafe-eval` that conflicts with the nonce CSP. Either finish or explicitly mark as non-launch scaffolding.
- **CI live smoke hits production:** `e2e-live` (`ci-cd.yml:157-174`) runs Playwright against `https://kartela.al` with default demo credentials (`tests/e2e/helpers/env.ts:26-27`), and `playwright.config.ts` defaults to production; a bare local `npm run test:e2e` targets production. Isolate live smoke from demo creds and make production targeting explicit.
- **Missing gate coverage:** backend jest e2e is in no workflow; frontend lint is broken (`next lint` removed in Next 16; ESLint 9 legacy `.eslintrc.json` ignored); no frontend unit tests; no coverage threshold; no `npm audit`/secret scan gate; `e2e-gate`/`perf-gate` have never had a green run.

### H9 — Dependency risk (production trees)

`npm audit --omit=dev` (non-destructive):

- **Backend: 25 (2 critical, 16 high, 7 moderate).** Critical: `cross-spawn@7.0.6` (via Prisma CLI chain; mostly CLI-time) and `proxy-addr@2.0.7` (Express/trust-proxy request path, IP spoofing). High: `@nestjs/platform-express` (multer DoS/file-filter gaps), `@nestjs/swagger` (js-yaml), `body-parser`, `compression`, `nodemailer` (multiple DoS/recipient-validation issues), `prisma`/`@prisma/config`, `fast-uri`, `postcss`, `source-map-js`, etc.
- **Frontend: 12 (1 critical, 8 high, 3 moderate).** `next@16.2.9` has critical RCE/SSRF/cache/DoS advisories (fixed in later 16.x); `axios@1.18.0` high; `sharp`/libvips, `postcss`, `dompurify`, `undici`, `follow-redirects`.
- **Overrides pin known-vulnerable versions:** `backend/package.json` pins `multer: 2.2.0` (advisory ≤2.4.0; latest 2.5.0) and `js-yaml: 4.2.0` (advisory ≤4.3.1; fixed 4.3.2+); `frontend/package.json` pins `next.postcss: 8.5.15` (advisory ≤8.5.22; latest 8.5.35). Bumping the lockfile alone will not fix these — the overrides must be raised too. Ops notes latest available: Next 16.5.3, axios 1.22.0, nodemailer 10.6.10, `@nestjs/platform-express` 12.7.4.
- **Fix:** raise the overrides and lockfiles to patched versions and re-run audit; add `npm audit`/gitleaks gates; consider pinning base images and Node 22/24. Do not ship a Next critical RCE on a public-facing healthcare app.

### H10 — AI sends clinical text to a third party, contrary to the docs

- `AI` routes are enabled by `@RequireFeature('ai_assist')`; `POST /ai/generate-soap` sends the raw `bullet_points` to Google Gemini (`ai.controller.ts:11-44`, `ai.service.ts:65-70`). Only `/ai/translate` de-identifies, and only for caller-supplied name/national ID/phone (regexes built from unsanitized input, random token collisions); `generate-soap` and `check-prescriptions` are not de-identified.
- The frontend sends patient context in translation (`soap-page.tsx:185-190`) and raw bullet points/medications (`:159,268`); `GEMINI_API_KEY` is undocumented in `.env.example`/Compose; `docs/architecture.md:115-132` claims every prompt is anonymised and HIPAA-style audited (false; it says Claude/GPT, not Gemini).
- No DPA, consent, human-approval record or clinical validation. **Recommendation:** disable the AI routes or gate behind explicit tenant opt-in, server-side de-identification, a signed DPA and documented human-approval/clinical review.

### H11 — Product/privacy/legal gaps visible in the current build

- **Privacy pages assert controls that do not exist:** `frontend/src/app/privacy/page.tsx:49,97-98` claims "End-to-end encryption … TLS 1.3" and "Row-level security in PostgreSQL"; `gdpr/page.tsx:55,59` claims a Data Processing Agreement and "encryption at rest"; `terms/page.tsx:92` claims row-level security. RLS is not active in the deploy path (B7); backups are plaintext (H8); no DPA exists in the repo.
- **No DPIA/DPO identity/company details/subprocessor list/retention schedule/consent capture UI.** Google OAuth, Jitsi, Gemini, PokPay, SMTP, Cloudflare, the VPS host are all absent from a subprocessor list. Terms are thin (no auto-renewal/refund/suspension/continuity), dated June 2026; `accept_terms` can be false at the API; signup has no links to terms/privacy.
- **Erasure is dangerous/broken:** `DELETE /patients/:id` hard-deletes and cascades; signed SOAP notes and FINALIZED prescriptions raise in triggers → 500; for patients without signed records it destroys clinically retained history. No anonymisation/retention policy; GDPR export omits allergies, odontogram, medication administrations, consents, intake, telemedicine.
- **Plan/legal scope:** DPT fiscalization is still `stub`; prescription signing is local HMAC (AKSHI production provider throws "not yet implemented"); both are legally required before billing/prescribing at scale. Data localisation/VPS jurisdiction unconfirmed; no subscription-continuity policy (R12). Telemedicine/AI/imaging must be honestly scoped or disabled.
- **Product gaps:** no legacy-data import (CSV export only); medication "dispensing" does not decrement inventory and has no pharmacy/e-prescription transmission; payment plans are unreachable (H4/§3); reports contain hardcoded/empty BI fields (`reports.service.ts:990,998-1009`); "analytics" page shows fake KPI deltas; document upload-url is a fabricated unsigned URL; no patient self-registration/online payment; audit retention hard-deletes without archive and is unscheduled.
- **Human reviews still required:** Albanian medical terminology (~12 flagged terms + 2 fallbacks); legal/DPA/DPIA/privacy/terms; clinical safety sign-off for AI; scope decisions for telemedicine/imaging/fiscalization/signature.

---

## 4. Documentation and test-claim drift (the launch record cannot be trusted)

`docs/PHASE1_LAUNCH_READINESS.md` and `docs/DATABASE.md` / `docs/SECURITY.md` / `docs/DECISIONS.md` / `docs/RLS_ROLLOUT.md` are snapshots from earlier cycles and contradict current state:

| Claim | Current reality |
|---|---|
| PHASE1: "CODE-READY", "nothing blocks on code", "5 ready" | Multiple code/config blockers above; CI down; requirements not executed |
| PHASE1: 833 tests / 64 suites; 22 migrations; FHIR Observation write only; ~1,809 keys; zero fallback-masked | **1,004 tests/68 suites; 25 migrations; 5 FHIR writes; 1,829 keys; 2 fallback-masked**; docs still at cycle 14 while code is at cycle 18 |
| PHASE1: "Rollback documented ✅ … git-SHA image versioning (cycle 4)" | No SHA tags anywhere; `:latest` in k8s; deploy rebuilds in place; no rollback runbook; `vps_deployment.md` has no rollback section |
| PHASE1: backup scripts "sound"; verify-backup "restores" | `verify-backup.sh` never restores; no encryption; offsite optional/silent; restore drill unrun |
| PHASE1: RLS isolation "12/12 + CI job" | Suite cannot run as scripted; CI job fails; RLS inactive by default; counts 38/37 vs actual 48/47 |
| PHASE1: "monitoring live" gated only on production access | `monitor.sh` probes unpublished port; no cron; no alert webhook configured; healthcheck URL mismatch |
| DATABASE.md: "22-migration chain"; "RLS enabled+forced on all tenant tables"; append-only history list | 25 migrations; `tenants`/`plans`/`platform_admins`/content/`_prisma_migrations` have no RLS; five "append-only" histories are mutable |
| SECURITY.md: "Platform admins: MFA mandatory"; CSP localhost hardcoded; telemedicine metadata-only | No admin MFA; CSP is nonce-based with a configurable but production-allowed `localhost:4000`; Jitsi is embedded and unauthenticated |
| OPERATIONS.md: tests non-blocking; deploy optional; gate list; backup path; Hermes watchdog | Tests are gating; deploy is automatic on push; gates are incomplete; path mismatch; watchdog not in repo |
| README: `docker compose up --build`; services/ports; `psql "$DATABASE_URL" -f prisma/rls_app_role.sql`; "Seed demo accounts"; "Configure PokPay" | No default compose file and only 80/443 published; `rls_app_role.sql` requires `-v app_db_password`; seeding is opt-in; Compose drops `POKPAY_*` |
| `.env.example`: `NEXT_PUBLIC_API_URL=https://api.kartela.al`; demo accounts true | Client appends `/auth/...` to base URL; prod should not enable demo accounts; flag is unused |

**Also stale:** root `i18n/*.json` (unreferenced fragment), `localization-audit.json` (claims 1,305 keys), `audit-reports/phase0-2026-12/i18n-fallback-inventory.md` (1,687 keys/215 files vs 1,829/221), `docs/language_switcher.tsx` (stray source), `docs/PRODUCTION_AUDIT.md` and `docs/FUNCTIONALITY_AUDIT_2026-06-16.md` (unmarked historical, wrong current status), README doc index misses PHASE1/OPERATIONS/RLS_ROLLOUT/CREDENTIAL_ROTATION/E2E_CI/PERFORMANCE_BASELINE, `architecture.md` describes Next 15/GraphQL-free? (API design is GraphQL, code is REST)/EKS/Prometheus/PagerDuty/IRSA that do not exist, `api_design.md` documents GraphQL and access tokens in bodies, and `deployment_and_scaling.md` presents EKS/RDS/S3/PITR/Prometheus as runbook steps with no implementation. `docs/RLS_ROLLOUT.md` also cites `./scripts/test-rls.sh` and `restore-drill.sh` as executable though they are mode 644. The June/cycle-1 open-item tables are cycle snapshots without "superseded" banners.

---

## 5. What is verified clean / worth preserving (expanded)

- **Backend security foundations:** bcrypt cost 12, account lockout, JWT role/tenant/patient re-read from DB (claims cannot escalate), separate admin secret, refresh hash rotation, reset tokens hashed/single-use/generic response, AES-GCM MFA secrets, bcrypt recovery codes, no SQL injection sinks, CORS allowlist, helmet/HSTS in production, Swagger off in production, global whitelist+forbid pipe (the trap is the controller bindings, not the pipe).
- **Tenant filters:** most services do explicit `tenant_id` filters and fail-closed in production when tenant context is absent; RLS policies are well-formed and fail closed when connected as the app role; transaction-local `set_config` is correct.
- **SOAP sign/amend, odontogram, clinical templates, duplicate/merge** (merge misses odontogram tables — see H6/§3), **FHIR read layer**, **patient search fix**, **lab sequential validation lock**, **CSP nonce** (nonce is really forwarded and read by Next 16.2.9), **public booking HMAC token**, **webhook fail-closed**, **frontend merge/odontogram/template UI** are real and should be kept.
- **Frontend i18n dictionaries** are clean (1,829 exact, no empty values); **no auth tokens in web storage**; **70 page routes** with real implementations; prior "island" pages now use `apiClient` + tenant context; **previous malformed-CSP finding is fixed**.

---

## 6. How to read the green numbers

- `1004/1004` is a real unit-test result and useful for regression, but it runs against mocks. No test executes the prescription trigger, the global guard chain for admin login, the global ValidationPipe on the affected filters, the refund Decimal path, the detached notification transaction, a real booking overlap, or the Compose stack.
- The database tests (RLS 12/12, immutability 7/7, odontogram 4/4, etc.) are real, but the **runner script is broken**, the suites cover only a subset of the 48 tables, and the decisive `app.bypass_rls` escape hatch is settable by the app role itself.
- The Playwright journeys were independently re-run in this audit (ops, 2026-12-21): **7/7 pass three times** on the local stack — 36.8 s on a fresh DB with 1 worker, then 22.4 s and 22.8 s with the documented 6-worker command repeated on the same DB; no flake or booking-slot overlap; the UI login-form journey passes. They still cover only the happy clinical path (no admin/patient-portal/booking-edge/MFA/contact flows), and CI has never run them successfully.

---

## 7. Remaining work before launch (ordered)

### 7.1 Code/config — release blockers

1. **Prescription trigger:** `RETURN NEW` on UPDATE (OLD only DELETE); DB-backed finalize/edit/cancel tests; verify seeded FINALIZED rows.
2. **PATIENT fail-closed:** central ownership helper; link/backfill patient accounts; expose `patient_id` in login + session store; tests for null `patient_id` on all patient-scoped endpoints; fix patient portal endpoints + dead link.
3. **Refund control:** Decimal-safe prior-refund sum; single transaction + status/version guard; real-DB partial-refund test.
4. **Postgres Compose UID:** `70:70` (or compatible image); fresh-volume `docker compose up` test.
5. **Admin control plane:** fix guards (`@Public` honored), CSRF metadata key, cookie domain, frontend CSRF fetch/header, remove/implement `adminSession`, fix `create-platform-admin.ts` adapter + no default password; add API + Playwright login→mutation tests.
6. **Plan catalog/entitlements/payments:** production-safe plan migration/seed; default FREE; subscription-status/expiry checks + continuity policy; pass all `POKPAY_*` through Compose; remove deploy literals; document real checkout; registration flow consistent with plans.
7. **RLS operations:** fix `test-rls.sh` URLs; fix password quoting; do not rotate live password from tests; fail-closed rollout; restrict `kartela_app` grants; protect platform/global tables; enforce remaining cross-tenant FKs; add immutability triggers for the five histories; update runbook counts/probes/coverage gate.
8. **Secrets/domain/TLS:** rotate Redis and any other leaked secrets; redact current-tree leaks + history or make repo private; pick canonical host; cookie Domain parent; real TLS or documented Cloudflare mode; fix `NEXT_PUBLIC_API_URL` and health URLs; fix UID 1000/1001; `chmod 600 .env`.
9. **CI/deploy:** owner clears GitHub billing; create/require the `production` environment with required reviewers and protect `main`; fix pre-deploy backup check and naming; migrate before traffic switch; tag/keep previous image and rollback; make deploy depend on all gates; separate deploy concurrency; pin Actions to SHAs + minimal permissions; SSH keys/fingerprint/non-root; fix `setup-vps.sh` and install all crons; fix monitor/healthcheck probes and alerting; implement encrypted offsite backups + restore/verify; fix k8s or label design-only.
10. **Functional fixes:** query DTOs across appointment/billing/imaging/inventory/lab/notification/prescription; SOAP diagnoses update; booking availability/timezone/overlap/identity/email/cancel; appointment PATCH state machine + delete cascade; notifications/reminders post-commit/cron; payment plans reachability + ledger + DTO; reports BI fields; AI disable/de-identify; MFA setup/disable + limiter; registration/contact/MFA/booking UI defects; patient list pagination; i18n of core routes.
11. **Dependencies:** raise overrides and update Next/axios/nodemailer/multer/express chain to patched versions; re-run `npm audit`.
12. **Legal/privacy/product:** rewrite privacy/terms to match reality; DPA/DPIA/subprocessor list/DPO/retention; consent UI + terms enforcement; erasure via anonymisation or block-with-explanation; legacy import; dispensing→inventory; DPT/signature production or explicit stubs; scope telemedicine/AI/imaging honestly; patient self-portal decision.

### 7.2 Human/owner gates (cannot be fixed by code alone)

- Clear GitHub account billing lock; restore Actions and get a **green** `ci-cd`, `rls-isolation`, `i18n-parity`, `e2e-gate`, `perf-gate`.
- Make the repository private before further exposure; complete `docs/CREDENTIAL_ROTATION.md` (rotation + demo-account sweep + secrets).
- Qualified Albanian legal counsel: Law 124/2024 + GDPR, DPIA/DPA/subprocessors, privacy/terms, retention vs erasure, breach notification, data locality/VPS jurisdiction, fiscalization/e-prescription validity.
- Albanian medical-terminology and clinical-safety sign-off (including AI).
- Decide launch scope honestly (telemedicine/AI/imaging/fiscalization/signature/payments must be functional or disabled, not described as complete).
- Pen-test and dependency/secret scan, manually until CI is green.

### 7.3 Production-gated (after the above)

1. Restore CI and verify all gates.
2. Repo private + rotation complete.
3. Staged RLS cutover using fixed tooling; verify as `kartela_app`; monitor.
4. Encrypted offsite backups + real restore drill; define RTO/RPO; alert on failure.
5. Monitoring/watchdog/crons live with a real paging channel; on-call documented.
6. Working TLS/DNS/domain; migrate-as-owner; smoke-test a real tenant; go-live watch.

---

## 8. Re-audit acceptance criteria

Do not accept another "CODE-READY" claim until all of these are demonstrated with reproducible evidence:

- [ ] Prescription create → finalize → read back → edit blocked → cancel behaves correctly on **real PostgreSQL**, with a DB-backed test.
- [ ] A PATIENT account with linked `patient_id` can read only itself; an unlinked PATIENT account is denied on every patient-scoped endpoint; seeded patient no longer has null link.
- [ ] Repeated partial refunds cannot exceed `grand_total`; concurrency test passes.
- [ ] `docker compose -f docker-compose.prod.yml up` reaches healthy on a clean volume; UID/permissions verified for uploads.
- [ ] Admin login → CSRF → create/update tenant/plan/user works in a browser and via API; `platform_admins` can be bootstrapped safely.
- [ ] Fresh DB has the intended plan catalog; registration and entitlement checks match the pricing policy; PokPay checkout/webhook tested in staging.
- [ ] RLS active as `kartela_app` in staging; `test-rls.sh` runs from an admin URL; rollout fails closed; app role cannot write `platform_admins`/`tenants`/`_prisma_migrations`; no stale counts.
- [ ] Repo private; old Redis/JWT/webhook secrets rotated; no secrets in current tree; secret scan green.
- [ ] Canonical host + TLS + cookie + CORS + health checks work on the actual target; browser login holds across refresh/idle.
- [ ] All filtered list endpoints return 200 through the global pipe; patient portal, doctor workspace tabs, inventory/imaging filters work.
- [ ] CI green: unit, lint, build, RLS, i18n, E2E, perf; deploy gates on all; pre-deploy backup exists; rollback path tested.
- [ ] Backups encrypted, offsite, verified by real restore; monitoring alerts reach a human; crons scheduled and reachable.
- [ ] No critical/high `npm audit` in production trees; no Next critical.
- [ ] Privacy/terms accurately describe controls; DPA/DPIA/subprocessor/retention/erasure decisions signed off.
- [ ] Telemedicine/AI/imaging either functional with provider/DPA/consent or disabled and labelled planned.

---

## 9. Method & evidence notes

- Agents: `be-sec` (task-1), `be-func` (task-2), `fe` (task-3), `db` (task-4), `ops` (task-5), `qa` (task-6), `docs` (task-7), `e2e` + `ops` (task-8, completed: `e2e` did stack/query/admin probes; `ops` re-ran the stack and all 7 Playwright journeys three times — 7/7 each — and reconfirmed admin/query probes). Read-only; no tracked source modified by agents. The lead restored generated `backend/tsconfig.build.tsbuildinfo` and `frontend/next-env.d.ts` and removed temporary Docker containers.
- Lead live probes: local throwaway stack (`scripts/e2e-local-stack.ps1`, backend :4000, frontend :3017, PG :5447, Redis :6387) seeded with demo data; SQL checks via `docker exec`; curl with seeded clinic-owner and patient accounts; built frontend served on :3099 to confirm `/admin` 307/`/admin/login` 200.
- Ops task-8 re-run (2026-12-21, 18:00–18:12): stack up via `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\e2e-local-stack.ps1` (pwsh absent; 25 migrations; seed OK; :4000/:3017). Journeys: (1) fresh DB, `--workers=1`, `--output=test-results/audit-e2e/playwright-output` → 7 passed (36.8 s); (2) documented `npm run test:e2e:local`, 6 workers, same DB → 7 passed (22.4 s); (3) repeat → 7 passed (22.8 s). Admin: `/admin` 307 → `/admin/login` 200; `POST /api/v1/admin/auth/login` 401 "No admin token provided", no Set-Cookie; `platform_admins=0`; admin routes 401 even with a valid clinic-owner session. Query filters: `/patients?search=` 200; `/appointments?startDate=…&endDate=…` and `/notifications?unread=true` 400. Logs: `test-results/audit-e2e/findings.md`, `journeys-run*.log`, `admin-probes.txt`. Stack down; generated `frontend/next-env.d.ts` restored.
- Note: Playwright clears the default `test-results/` directory on startup. The lead's first journey run and ops' first attempt hung silently (zero workers, no output) because the runner log was redirected **inside** `test-results/audit-e2e/` (open file handle on Windows); logging outside `test-results/` or passing `--output` elsewhere runs normally. This is an audit-tooling gotcha, not a product defect. No tracked source was modified; the only tracked file changed by this audit is this report. No test containers created by this audit remain.

### Confirmed live/DB evidence summary

| Finding | Evidence |
|---|---|
| Prescription finalize no-op | API 200 → `DRAFT`; before/after DB `DRAFT|null`; SQL `UPDATE 1` but unchanged |
| PATIENT fail-open | Patient account `patient_id:null`; 6 cross-patient GETs 200 incl. PDF |
| Query filters 400 | 7 endpoints 400 with `property X should not exist`; `/patients?search=` 200 |
| Playwright journeys | 7/7 pass 3x (fresh DB + repeated; 36.8/22.4/22.8 s); no flake; UI login passes |
| Admin login dead | POST login 401 "No admin token provided"; no `platform_admins`; `/admin` 307 |
| SOAP diagnoses PATCH | 500; diagnosis count unchanged (rollback) |
| Postgres UID | `id postgres` = 70; initdb as 999 fails; 70 succeeds |
| Leaked Redis secret | Present in two current-tree reports + commit `ac105c8:docker/redis.conf` (redacted) |
| CI down | Job annotation: account locked due to billing issue; 0 steps; failures since June 29 |
| Fresh DB RLS | 48/48 tenant tables enforced as app role; 6 global tables unprotected; app-role probes succeeded on global tables |
| Migration chain | 25/25 apply; zero drift; 54 tables |
| Backend/unit | 1,004/1,004; 68 suites; 0 skipped; 51.7% statements |
| Frontend | Next 16.2.9 build clean; TS clean; i18n 1,829/1,829; lint broken |
| Dependencies | backend 2 critical/16 high; frontend 1 critical/8 high (prod) |

---

## 10. Follow-up remediation PRs (opened 2026-12-21 by `1doornowhoreatall`)

These are proposed fixes, not yet merged; CI checks on them still fail on the account billing lock, so they are **locally verified only**.

- **PR #38 — `fix(ops): unblock prod compose, deploy sequencing/rollback, RLS runner & cron wiring`** (13 files): postgres UID 70, backend uid override removed, POKPAY/SMS/STORAGE env forwarded; deploy `needs` RLS+i18n, working pre-deploy backup gate, migrate-before-switch, health gate with `:previous` image auto-rollback (migrations not reverted); deploy.sh `chmod 600 .env`; `test-rls.sh` admin-URL fix (verified: RLS 12/12 + immutability 7/7, DB dropped); backup single-quote/offsite/umask/verify fixes; setup-vps clone + cron installs; scripts load `.env`, use Caddy URL. Verified end-to-end on compose: empty DB → backup → 25 migrations / 54 tables → backend ready 200 → uploads write; rollback drill v1→bad→v1 healthy in ~4 s.
- **PR #39 — `fix(deps): clear critical/high production npm advisories`** (6 files): backend prod audit **2 critical/16 high → 0/0/0**; frontend **1 critical/8 high → 0/0** (1 moderate `i18next` remains; major upgrade deferred); root 0. Bumps Nest platform-express 11.2.14 / swagger 11.4.8, Prisma 7.10.1, nodemailer 10.6.10, Next 16.5.3, axios 1.22.0 and replaces the vulnerable overrides (multer 2.5.0, js-yaml 4.3.3, postcss 8.5.35, dompurify 3.5.2, undici 7.30.5, …). Verified: 68 suites / 1,004 tests, `nest build`, `next build` (65 pages), fixed RLS runner on Prisma 7.10.1.
- **PR #40 — `fix(ops): use kartela.al as the single canonical app host`** (5 files): `APP_DOMAIN=kartela.al` + `FRONTEND_ORIGIN=https://kartela.al` in `deploy.sh`, DNS docs, `robots.txt`, Caddyfile note. Fixes sibling-domain auth cookies (`app.kartela.al` from `api.kartela.al` was rejected by browsers) and CORS mismatch. TLS/Cloudflare mode remains an infra decision.

Still required before launch (owner/production side): clear GitHub billing and get green CI; make repo private and rotate the leaked secrets; run the fixed RLS cutover; configure real DNS/TLS; wire offsite encrypted backups and a restore drill; fix the remaining application blockers (prescription trigger, PATIENT fail-open, admin guard/CSRF, query DTOs, plan catalog).
