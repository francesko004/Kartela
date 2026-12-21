#!/usr/bin/env bash
# =============================================================================
# Kartela.al — Backup RESTORE drill (addresses OPS-C2: "DR unproven")
#
# Restores the latest (or a specified) pg_dump backup produced by
# scripts/backup.sh into a THROWAWAY database on the same PostgreSQL server,
# runs sanity queries (row counts for patients / appointments / audit_logs +
# the Prisma migration ledger), then drops the drill database.
#
# SAFETY:
#   - The ONLY databases this script creates or drops are named
#     restore_drill_<timestamp>. The cleanup trap refuses to drop anything
#     whose name does not carry that prefix.
#   - It never modifies the production database (kartela_emr): no writes,
#     no locks taken against it, no ALTER of any existing object.
#   - The backup file is only ever read (gunzip -c ... | psql); it is never
#     modified or deleted.
#   - Secret values are never echoed: SUPERUSER_URL is only consumed inside
#     psql commands; PostgreSQL connection errors do not include passwords.
#
# Usage:
#   export SUPERUSER_URL='postgresql://postgres:pass@HOST:5432/postgres'
#   bash scripts/restore-drill.sh
#
# Optional environment:
#   BACKUP_DIR=/path/to/backups      (default: ./backups, else /opt/kartela/backups)
#   BACKUP_FILE=/path/to/x.sql.gz    (drill a specific backup instead of latest)
#
# Host requirements: psql, gunzip, python3. The server must have free disk
# roughly >= 2x the uncompressed database size for the drill database.
#
# Exit codes: 0 = drill PASSED, 1 = drill FAILED (the throwaway database is
# dropped in either case). Schedule e.g. monthly; see docs/RLS_ROLLOUT.md and
# the ops P2 recommendation (documented, rehearsed restore runbook).
# =============================================================================
set -euo pipefail

TS="$(date +%Y%m%d_%H%M%S)"
DB="restore_drill_${TS}"
ADMIN_URL=""

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { log "FAIL: $*" >&2; exit 1; }

cleanup() {
  local rc=$?
  if [ -n "$ADMIN_URL" ]; then
    case "$DB" in
      restore_drill_*)
        psql "$ADMIN_URL" -q -c "DROP DATABASE IF EXISTS \"${DB}\" WITH (FORCE)" >/dev/null 2>&1 || true
        log "Throwaway database dropped: $DB"
        ;;
      *)
        log "SAFETY: refusing to drop database '${DB}' (unexpected name — not a restore_drill_* name)" >&2
        ;;
    esac
  fi
  exit "$rc"
}
trap cleanup EXIT

# --- Inputs ------------------------------------------------------------------
if [ -z "${SUPERUSER_URL:-}" ]; then
  cat >&2 <<'USAGE'
restore-drill.sh — backup RESTORE drill for Kartela.al EMR.

Required environment:
  SUPERUSER_URL  postgres URL of the PostgreSQL SERVER hosting the backups
                 (e.g. postgresql://postgres:pass@HOST:5432/postgres)

Optional:
  BACKUP_DIR     directory holding kartela_db_*.sql.gz (default: ./backups,
                 else /opt/kartela/backups)
  BACKUP_FILE    drill a specific backup instead of the latest

Creates and drops ONLY a throwaway database named restore_drill_<ts>.
Never modifies the production database or the backup file.
USAGE
  exit 2
fi
case "$SUPERUSER_URL" in
  postgres://*|postgresql://*) ;;
  *) die "SUPERUSER_URL must be a postgresql:// URL" ;;
esac

for tool in psql gunzip python3; do
  command -v "$tool" >/dev/null 2>&1 || die "required tool not found on PATH: $tool"
done

if [ -z "${BACKUP_DIR:-}" ]; then
  if [ -d "$PWD/backups" ]; then BACKUP_DIR="$PWD/backups";
  elif [ -d /opt/kartela/backups ]; then BACKUP_DIR=/opt/kartela/backups;
  else die "no backup directory found (tried ./backups and /opt/kartela/backups); set BACKUP_DIR";
  fi
fi

if [ -z "${BACKUP_FILE:-}" ]; then
  BACKUP_FILE="$(ls -t "$BACKUP_DIR"/kartela_db_*.sql.gz 2>/dev/null | head -1 || true)"
fi
if [ -z "$BACKUP_FILE" ] || [ ! -s "$BACKUP_FILE" ]; then
  die "no non-empty backup found in $BACKUP_DIR (expected kartela_db_<timestamp>.sql.gz)"
fi

log "=== Kartela.al restore drill ==="
log "Backup under test : $BACKUP_FILE ($(du -h "$BACKUP_FILE" | awk '{print $1}'))"
log "Throwaway database: $DB (will be dropped on exit)"

# --- Integrity ----------------------------------------------------------------
log "Test 1/5: gzip integrity"
gunzip -t "$BACKUP_FILE" || die "backup file is corrupted (gzip -t failed)"
log "PASS: gzip integrity OK"

# --- Build drill URLs (path-swapped; same technique as scripts/test-rls.sh) ---
read -r ADMIN_URL DRILL_URL <<< "$(python3 - "$SUPERUSER_URL" "$DB" <<'PY'
import sys
from urllib.parse import urlparse, urlunparse
u = urlparse(sys.argv[1])
admin = urlunparse(u._replace(path='/postgres', query='', fragment=''))
drill = urlunparse(u._replace(path='/' + sys.argv[2], query='', fragment=''))
print(admin, drill)
PY
)"

log "Test 2/5: server reachable"
psql "$ADMIN_URL" -Atc 'SELECT 1' >/dev/null || die "cannot reach the PostgreSQL server via SUPERUSER_URL"

log "Test 3/5: creating throwaway database and restoring"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE \"${DB}\"" \
  || die "could not create throwaway database $DB"
if ! gunzip -c "$BACKUP_FILE" | psql "$DRILL_URL" -v ON_ERROR_STOP=1 --single-transaction -q; then
  die "RESTORE FAILED — the dump did not apply cleanly (psql errors above)"
fi
log "PASS: restore completed without errors"

# --- Sanity queries ------------------------------------------------------------
log "Test 4/5: sanity queries on the restored database"
count_table() { psql "$DRILL_URL" -Atq -c "SELECT count(*) FROM \"$1\""; }

PATIENTS="$(count_table patients)" || die "sanity query failed: patients table missing/unreadable in the restored database"
APPOINTMENTS="$(count_table appointments)" || die "sanity query failed: appointments table missing/unreadable in the restored database"
AUDIT_LOGS="$(count_table audit_logs)" || die "sanity query failed: audit_logs table missing/unreadable in the restored database"
MIGRATIONS="$(psql "$DRILL_URL" -Atq -c 'SELECT count(*) FROM _prisma_migrations' 2>/dev/null || echo 0)"

log "Row counts — patients: $PATIENTS | appointments: $APPOINTMENTS | audit_logs: $AUDIT_LOGS"
log "Migration ledger rows (_prisma_migrations): $MIGRATIONS"
if [ "$PATIENTS" = "0" ]; then
  log "WARN: patients table is empty — the backup may predate any patient data (or the dump was taken from an empty environment)"
fi
if [ "$MIGRATIONS" = "0" ]; then
  log "WARN: no _prisma_migrations rows — dump may predate Prisma migration tracking"
fi

# --- Result ---------------------------------------------------------------------
log "Test 5/5: cleanup (trap will drop $DB on exit)"
log "=== RESTORE DRILL PASSED ==="
log "A restorable backup exists; restore time for this dump: see timestamps above."
log "Record this drill in the ops log (date, backup file, counts) — evidence for OPS-C2."
exit 0
