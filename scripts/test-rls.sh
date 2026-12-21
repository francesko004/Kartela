#!/usr/bin/env bash
# Kartela.al — RLS tenant-isolation test runner.
# Creates a throwaway database, applies all migrations (schema + RLS), creates the
# non-superuser app role, seeds deterministic test data, and asserts cross-tenant
# isolation as the app role. Exits non-zero on the first failed assertion.
#
# Usage:
#   SUPERUSER_URL='postgresql://postgres:pass@localhost:5433/postgres' ./scripts/test-rls.sh
#
# Requires: psql, npx (Prisma), python3. Creates and drops database rls_test_<ts>.
set -euo pipefail

: "${SUPERUSER_URL:?SUPERUSER_URL is required, e.g. postgresql://postgres:pass@localhost:5433/postgres}"

TS=$(date +%s)
DB="rls_test_${TS}"
APP_PASS="rls_test_app_${TS}"

ADMIN_URL=$(python3 - "$SUPERUSER_URL" <<'PY'
import sys
from urllib.parse import urlparse, urlunparse
u = urlparse(sys.argv[1])
print(urlunparse(u._replace(path='/postgres', query='', fragment='')))
PY
)

OWNER_URL=$(python3 - "$SUPERUSER_URL" "$DB" <<'PY'
import sys
from urllib.parse import urlparse, urlunparse
u = urlparse(sys.argv[1])
print(urlunparse(u._replace(path='/' + sys.argv[2])))
PY
)
APP_URL=$(python3 - "$OWNER_URL" kartela_app "$APP_PASS" <<'PY'
import sys
from urllib.parse import urlparse, urlunparse
u = urlparse(sys.argv[1])
net = u.netloc.rsplit('@', 1)[-1]
print(urlunparse(u._replace(netloc=f'{sys.argv[2]}:{sys.argv[3]}@{net}')))
PY
)

cleanup() {
  # DROP DATABASE must run against the admin database, not the database being dropped.
  case "$DB" in
    rls_test_*)
      psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS \"${DB}\" WITH (FORCE)" >/dev/null 2>&1 || true
      ;;
    *)
      echo "SAFETY: refusing to drop database '${DB}' (unexpected name)" >&2
      ;;
  esac
}
trap cleanup EXIT

echo "==> Creating test database ${DB}"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -qc "CREATE DATABASE \"${DB}\""

echo "==> Applying migrations (schema + RLS) as owner"
DATABASE_URL="$OWNER_URL" npx prisma migrate deploy --schema=prisma/schema.prisma

echo "==> Creating non-superuser app role"
psql "$OWNER_URL" -v ON_ERROR_STOP=1 -v app_db_password="'${APP_PASS}'" -f prisma/rls_app_role.sql

echo "==> Seeding isolation test data"
psql "$OWNER_URL" -v ON_ERROR_STOP=1 -f tests/rls/01_seed_isolation_data.sql

echo "==> Running isolation assertions as non-superuser app role"
psql "$APP_URL" -v ON_ERROR_STOP=1 -f tests/rls/02_isolation_assertions.sql

echo "==> Running clinical immutability trigger tests (owner role)"
psql "$OWNER_URL" -v ON_ERROR_STOP=1 -f tests/rls/03_immutability_triggers.sql

echo "==> RLS + immutability test suite PASSED"
