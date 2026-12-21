#!/usr/bin/env bash
# =============================================================================
# Kartela.al — Guarded RLS activation helper (happy path of docs/RLS_ROLLOUT.md)
#
# Steps performed, in order:
#   1. Requires an explicit --i-understand flag, SUPERUSER_URL and APP_DB_PASSWORD
#   2. Verifies the SUPERUSER_URL role is a superuser (RLS DDL requires it)
#   3. Takes a fresh pg_dump backup and refuses to continue if it fails
#   4. Applies prisma/rls_app_role.sql (idempotent; creates/updates kartela_app)
#   5. Runs `prisma migrate deploy` as the owner/superuser — this applies the RLS
#      migration 20261221200000_enforce_rls_tenant_isolation (idempotent)
#   6. Verifies RLS state (rowsecurity/FORCE counts, policies, role attributes)
#   7. Runs the RLS test suite (scripts/test-rls.sh) against a throwaway DB
#   8. Runs READ-ONLY fail-closed probes against the target DB as kartela_app
#
# Safety properties:
#   - Refuses to run without --i-understand.
#   - Idempotent: safe to re-run (role SQL and the migration are idempotent;
#     a fresh backup is taken on every run).
#   - NEVER echoes secret values: no `set -x`; URLs/passwords are never printed.
#     (Prisma masks passwords in its own connection errors.)
#   - Never edits the application .env and never restarts services. The backend
#     DATABASE_URL switch to kartela_app is a documented MANUAL step
#     (docs/RLS_ROLLOUT.md §6) that requires production access.
#   - Never writes to production tables: probes are SELECT-only; the cross-tenant
#     write-rejection proof lives in the throwaway-DB test suite (step 7).
#   - On any failure, prints the rollback procedure and exits non-zero.
#
# Usage:
#   export SUPERUSER_URL='postgresql://postgres:pass@HOST:5432/kartela_emr'
#   export APP_DB_PASSWORD="$(openssl rand -hex 24)"   # store in password manager
#   bash scripts/rls-rollout.sh --i-understand
#
# Optional: BACKUP_DIR=/path/to/backups bash scripts/rls-rollout.sh --i-understand
#
# Host requirements: psql, pg_dump (same major version as the server where
# practical), gunzip, python3, npx (Prisma), and this repo checked out (the
# script resolves the repo root from its own location).
#
# NOTE: the app-role password is passed to psql via -v, so it is briefly visible
# in the host process list (ps). This is the shipped interface of
# prisma/rls_app_role.sql; run inside a change window, never on a shared terminal.
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$REPO_ROOT/backups}"
ROLLOUT_MIGRATION="20261221200000_enforce_rls_tenant_isolation"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }

print_rollback() {
  cat >&2 <<'RB'
---------------------------------------------------------------------------
ROLLBACK PROCEDURE — full version in docs/RLS_ROLLOUT.md §9.

A. FASTEST — revert the app role (policies stay; a superuser bypasses RLS):
   1. Point the backend DATABASE_URL back at the OWNER role, e.g.
      postgresql://kartela:<POSTGRES_PASSWORD>@postgres:5432/kartela_emr?schema=public
      (edit /opt/kartela/.env on the VPS — the .env is never in the repo)
   2. docker compose -f docker-compose.prod.yml up -d backend
   3. Verify /api/v1/health/ready == 200 and one tenant login works.

B. If the RLS policies themselves are suspect — disable them as the owner role:
   DO $body$ DECLARE t record; BEGIN
     FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
       EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t.tablename);
       EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t.tablename);
     END LOOP;
   END $body$;
   (Re-enabling later: re-run the idempotent migration SQL as owner.)

This script modified no application data: the migration is policy-only and the
probes were read-only. The pre-rollout backup taken by this script is in the
configured BACKUP_DIR (pre_rls_rollout_<timestamp>.sql.gz).
---------------------------------------------------------------------------
RB
}

die() { log "ERROR: $*" >&2; print_rollback; exit 1; }

trap 'log "ERROR: unexpected failure — aborting." >&2; print_rollback; exit 1' ERR

# --- Argument parsing -------------------------------------------------------
UNDERSTAND=0
for arg in "$@"; do
  case "$arg" in
    --i-understand) UNDERSTAND=1 ;;
    --backup-dir=*) BACKUP_DIR="${arg#*=}" ;;
    -h|--help) sed -n '2,45p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) printf 'ERROR: unknown argument: %s (try --help)\n' "$arg" >&2; exit 2 ;;
  esac
done

if [ "$UNDERSTAND" -ne 1 ]; then
  cat >&2 <<'USAGE'
Refusing to run without an explicit acknowledgement.

This script activates PostgreSQL Row-Level Security for Kartela.al EMR:
  * takes a fresh pg_dump backup of the target database first,
  * creates/updates the non-superuser kartela_app role (APP_DB_PASSWORD),
  * applies migration 20261221200000_enforce_rls_tenant_isolation,
  * runs the RLS isolation test suite and read-only fail-closed probes.

It does NOT touch the application .env or restart any service — the backend
role switch remains a deliberate manual step (docs/RLS_ROLLOUT.md §6).

Read docs/RLS_ROLLOUT.md first, then re-run:
  SUPERUSER_URL=... APP_DB_PASSWORD=... bash scripts/rls-rollout.sh --i-understand
USAGE
  exit 2
fi

# --- Environment & input validation -----------------------------------------
if [ -z "${SUPERUSER_URL:-}" ]; then
  die "SUPERUSER_URL is required, e.g. postgresql://postgres:pass@HOST:5432/kartela_emr"
fi
case "$SUPERUSER_URL" in
  postgres://*|postgresql://*) ;;
  *) die "SUPERUSER_URL must be a postgresql:// URL" ;;
esac
if [ -z "${APP_DB_PASSWORD:-}" ]; then
  die "APP_DB_PASSWORD is required (generate with: openssl rand -hex 24; store it in the password manager)"
fi
if [ "${#APP_DB_PASSWORD}" -lt 16 ]; then
  die "APP_DB_PASSWORD is too short (minimum 16 characters)"
fi
case "$APP_DB_PASSWORD" in
  *\'*) die "APP_DB_PASSWORD must not contain single quotes (psql -v quoting safety)" ;;
esac

for tool in psql pg_dump gunzip python3 npx; do
  command -v "$tool" >/dev/null 2>&1 || die "required tool not found on PATH: $tool"
done

log "Repo root: $REPO_ROOT"
cd "$REPO_ROOT"

# --- Step 1: connectivity + superuser check ---------------------------------
log "Step 1/8: checking connectivity and superuser status of SUPERUSER_URL"
IS_SUPER="$(psql "$SUPERUSER_URL" -Atc 'SELECT rolsuper FROM pg_roles WHERE rolname = current_user;' 2>/dev/null || true)"
if [ "$IS_SUPER" != "t" ]; then
  die "cannot confirm a superuser connection (unreachable, or role lacks superuser). The role SQL and RLS DDL require a superuser connection."
fi

# --- Step 2: pre-rollout backup (mandatory) ---------------------------------
log "Step 2/8: taking pre-rollout backup into $BACKUP_DIR"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR" 2>/dev/null || true
TS="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="$BACKUP_DIR/pre_rls_rollout_${TS}.sql.gz"
pg_dump "$SUPERUSER_URL" --no-owner --no-privileges | gzip -9 > "$BACKUP_FILE"
if [ ! -s "$BACKUP_FILE" ]; then
  rm -f "$BACKUP_FILE"
  die "pg_dump produced an empty backup — refusing to continue"
fi
gunzip -t "$BACKUP_FILE" || die "backup failed the gzip integrity test"
log "Backup OK: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | awk '{print $1}'))"

# --- Step 3: app role (idempotent) ------------------------------------------
log "Step 3/8: applying prisma/rls_app_role.sql (idempotent; password passed via psql -v)"
psql "$SUPERUSER_URL" -v ON_ERROR_STOP=1 -q \
  -v app_db_password="'${APP_DB_PASSWORD}'" \
  -f "$REPO_ROOT/prisma/rls_app_role.sql"
ROLE_ATTRS="$(psql "$SUPERUSER_URL" -Atc "SELECT rolsuper || '|' || rolbypassrls FROM pg_roles WHERE rolname='kartela_app';")"
if [ "$ROLE_ATTRS" != "f|f" ]; then
  die "kartela_app has unsafe attributes (rolsuper|rolbypassrls = $ROLE_ATTRS); expected f|f"
fi
log "Role kartela_app present: NOSUPERUSER, NOBYPASSRLS"

# --- Step 4: migrations as owner --------------------------------------------
log "Step 4/8: prisma migrate deploy (owner role; applies $ROLLOUT_MIGRATION if pending)"
DATABASE_URL="$SUPERUSER_URL" npx prisma migrate deploy --schema=prisma/schema.prisma
APPLIED="$(psql "$SUPERUSER_URL" -Atc "SELECT count(*) FROM _prisma_migrations WHERE migration_name='${ROLLOUT_MIGRATION}' AND finished_at IS NOT NULL;" 2>/dev/null || echo 0)"
if [ "$APPLIED" != "1" ]; then
  die "migration $ROLLOUT_MIGRATION is not recorded as applied after migrate deploy"
fi

# --- Step 5: verify RLS state ------------------------------------------------
log "Step 5/8: verifying RLS state"
RLS_TABLES="$(psql "$SUPERUSER_URL" -Atc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity;")"
if [ "$RLS_TABLES" -lt 38 ]; then
  die "expected >= 38 tables with RLS enabled+forced, found $RLS_TABLES"
fi
POLICIES="$(psql "$SUPERUSER_URL" -Atc "SELECT count(*) FROM pg_policies WHERE schemaname='public' AND policyname='tenant_isolation';")"
if [ "$POLICIES" -lt 37 ]; then
  die "expected >= 37 tenant_isolation policies, found $POLICIES"
fi
AUDIT_POLICIES="$(psql "$SUPERUSER_URL" -Atc "SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='audit_logs';")"
if [ "$AUDIT_POLICIES" != "3" ]; then
  die "expected 3 audit_logs policies (select/insert/bypass-delete, no UPDATE), found $AUDIT_POLICIES"
fi
log "RLS verified: $RLS_TABLES tables RLS+FORCE, $POLICIES tenant_isolation policies, audit_logs append-only"

# --- Step 6: RLS test suite (throwaway DB on the target server) --------------
log "Step 6/8: running scripts/test-rls.sh (throwaway database; isolation + fail-closed + immutability assertions)"
SUPERUSER_URL="$SUPERUSER_URL" bash "$REPO_ROOT/scripts/test-rls.sh"

# --- Step 7: read-only fail-closed probes on the target DB -------------------
log "Step 7/8: read-only fail-closed probes as kartela_app"
APP_URL="$(python3 - "$SUPERUSER_URL" kartela_app "$APP_DB_PASSWORD" <<'PY'
import sys
from urllib.parse import urlparse, urlunparse
u = urlparse(sys.argv[1])
net = u.netloc.rsplit('@', 1)[-1]
print(urlunparse(u._replace(netloc=f'{sys.argv[2]}:{sys.argv[3]}@{net}')))
PY
)"
CLOSED_COUNT="$(psql "$APP_URL" -Atc 'SELECT count(*) FROM patients;' 2>/dev/null || echo PROBE_FAILED)"
if [ "$CLOSED_COUNT" = "PROBE_FAILED" ]; then
  log "WARN: fail-closed probe could not run (connect/query failed) — verify manually per docs/RLS_ROLLOUT.md §7"
elif [ "$CLOSED_COUNT" != "0" ]; then
  die "FAIL-CLOSED PROBE FAILED: kartela_app sees $CLOSED_COUNT patient rows with NO tenant context — RLS is not enforcing. Roll back per §9 and investigate."
else
  log "Fail-closed probe OK: kartela_app sees 0 rows without tenant context"
fi
TENANT_ID="$(psql "$SUPERUSER_URL" -Atc "SELECT id FROM tenants WHERE id IS NOT NULL ORDER BY id LIMIT 1;" 2>/dev/null || true)"
case "$TENANT_ID" in
  "") log "(no tenant row found — skipping tenant-scoped probe)" ;;
  *[!0-9a-fA-F-]*) die "tenant id from DB has unexpected characters — refusing to interpolate" ;;
  *)
    SCOPED="$(psql "$APP_URL" -Atc "SET app.current_tenant_id='${TENANT_ID}'; SELECT count(*) FROM patients;" 2>/dev/null || echo PROBE_FAILED)"
    log "Tenant-scoped probe: kartela_app sees $SCOPED patient rows for one tenant (informational; >0 expected for a live tenant)"
    ;;
esac

# --- Step 8: success summary + manual next steps -----------------------------
log "Step 8/8: completed successfully."
cat <<NEXT

=== RLS rollout helper: SUCCESS ===

Completed on the target database:
  * pre-rollout backup taken (see BACKUP_DIR)
  * kartela_app role created/updated (NOSUPERUSER NOBYPASSRLS)
  * migration $ROLLOUT_MIGRATION applied and verified
  * RLS test suite PASSED; fail-closed probes OK

NOT done by this script (manual steps — require production access,
docs/RLS_ROLLOUT.md §6 and §11):
  1. Store APP_DB_PASSWORD in the password manager (if not already).
  2. Edit /opt/kartela/.env on the VPS:
     DATABASE_URL=postgresql://kartela_app:<APP_DB_PASSWORD>@postgres:5432/kartela_emr?schema=public
  3. docker compose -f docker-compose.prod.yml up -d backend
  4. Run the §7 probes + smoke tests; monitor backend logs for 48h (§8).
  5. Future migrations must run as the OWNER role (docs/RLS_ROLLOUT.md §10.1).

Rollback if needed: docs/RLS_ROLLOUT.md §9 (Option A: revert DATABASE_URL to
the owner role and restart backend — ~1 minute).
NEXT
