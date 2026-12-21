#!/usr/bin/env bash
# ==============================================================================
# Kartela.al — Appointment Reminder Cron Script
# ==============================================================================
# Triggers the appointment reminder service via API endpoint.
# Schedule: every 30 minutes via cron (installed by scripts/setup-vps.sh).
#
# Default API_URL goes through Caddy on localhost:80 — the backend port (4000)
# is not published on the host, so http://localhost:4000 is unreachable from
# cron. CRON_SECRET is read from the environment or /opt/kartela/.env.
#
# No 3rd-party keys required — SMS gracefully falls back to stub mode.
# ==============================================================================
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/opt/kartela}"
ENV_FILE="${ENV_FILE:-$PROJECT_DIR/.env}"
API_URL="${API_URL:-http://localhost/api/v1}"

get_env() {
  local key="$1" value=""
  if [ -f "$ENV_FILE" ]; then
    value=$(grep -E "^${key}=" "$ENV_FILE" | tail -1 | cut -d= -f2- \
      | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true)
  fi
  printf '%s' "$value"
}

if [ -z "${CRON_SECRET:-}" ] && [ -f "$ENV_FILE" ]; then
  CRON_SECRET=$(get_env CRON_SECRET)
fi

# Fail closed instead of using a weak built-in default.
if [ -z "${CRON_SECRET:-}" ] || [ "${CRON_SECRET}" = "internal-cron-secret" ]; then
  echo "[$(date -Is)] ERROR: CRON_SECRET is not set (or is the insecure default). Aborting."
  exit 1
fi

ENDPOINT="${API_URL}/cron/appointment-reminders"

echo "[$(date -Is)] Triggering appointment reminders..."

RESPONSE=$(curl -sS -X POST "${ENDPOINT}" \
  -H "Content-Type: application/json" \
  -H "X-Cron-Secret: ${CRON_SECRET}" \
  -d '{}' \
  -w "\n%{http_code}" \
  2>/dev/null) || RESPONSE=$'\n000'

HTTP_CODE=$(printf '%s\n' "$RESPONSE" | tail -1)
BODY=$(printf '%s\n' "$RESPONSE" | sed '$d')

if [ "$HTTP_CODE" = "200" ]; then
  echo "[$(date -Is)] OK: ${BODY}"
else
  echo "[$(date -Is)] ERROR (HTTP $HTTP_CODE): ${BODY}"
  exit 1
fi
