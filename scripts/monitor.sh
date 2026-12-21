#!/usr/bin/env bash
# ==============================================================================
# Kartela.al — System Monitoring Script
# ==============================================================================
# Checks system health: CPU, memory, disk, Docker containers, backend health.
# Sends alerts when thresholds are breached. No 3rd-party monitoring tool required.
#
# Schedule: every 1 minute via cron (installed by scripts/setup-vps.sh).
#   * * * * * /opt/kartela/scripts/monitor.sh >> /opt/kartela/backups/monitor.log 2>&1
#
# Alerts are logged to stderr (captured by cron) and can be forwarded to
# Telegram/email via ALERT_WEBHOOK env var.
# ==============================================================================
set -euo pipefail

# Thresholds
CPU_THRESHOLD="${CPU_THRESHOLD:-90}"      # percent
MEM_THRESHOLD="${MEM_THRESHOLD:-90}"      # percent
DISK_THRESHOLD="${DISK_THRESHOLD:-95}"    # percent
PROJECT_DIR="${PROJECT_DIR:-/opt/kartela}"
ENV_FILE="${ENV_FILE:-$PROJECT_DIR/.env}"
HEALTH_URL="${HEALTH_URL:-http://localhost/api/v1/health/live}"
ALERT_WEBHOOK="${ALERT_WEBHOOK:-}"        # optional webhook URL for alerts

get_env() {
  local key="$1" value=""
  if [ -f "$ENV_FILE" ]; then
    value=$(grep -E "^${key}=" "$ENV_FILE" | tail -1 | cut -d= -f2- \
      | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true)
  fi
  printf '%s' "$value"
}

if [ -z "$ALERT_WEBHOOK" ] && [ -f "$ENV_FILE" ]; then
  ALERT_WEBHOOK=$(get_env ALERT_WEBHOOK)
fi

ALERTS=""

send_alert() {
  local message="$1"
  local severity="${2:-WARNING}"
  echo "[$(date -Is)] [${severity}] ${message}" >&2
  if [ -n "$ALERT_WEBHOOK" ]; then
    # JSON-encode the payload so quotes/newlines in messages cannot break it.
    local payload
    payload=$(python3 -c 'import json,sys; print(json.dumps({"severity":sys.argv[1],"message":sys.argv[2],"timestamp":sys.argv[3]}))' \
      "$severity" "$message" "$(date -Is)" 2>/dev/null || true)
    if [ -n "$payload" ]; then
      curl -s -X POST "$ALERT_WEBHOOK" \
        -H "Content-Type: application/json" \
        -d "$payload" \
        >/dev/null 2>&1 || true
    fi
  fi
}

# ── CPU Check ────────────────────────────────────────────────────────────────
CPU_USAGE=$(top -bn1 | grep "Cpu(s)" | awk '{print 100 - $8}' | cut -d. -f1)
if [ -n "$CPU_USAGE" ] && [ "$CPU_USAGE" -gt "$CPU_THRESHOLD" ]; then
  ALERTS="${ALERTS}\nCPU usage at ${CPU_USAGE}% (threshold: ${CPU_THRESHOLD}%)"
  send_alert "CPU usage at ${CPU_USAGE}% (threshold: ${CPU_THRESHOLD}%)" "CRITICAL"
fi

# ── Memory Check ──────────────────────────────────────────────────────────────
MEM_USAGE=$(free | awk '/Mem:/ {printf "%.0f", $3/$2*100}')
if [ -n "$MEM_USAGE" ] && [ "$MEM_USAGE" -gt "$MEM_THRESHOLD" ]; then
  ALERTS="${ALERTS}\nMemory usage at ${MEM_USAGE}% (threshold: ${MEM_THRESHOLD}%)"
  send_alert "Memory usage at ${MEM_USAGE}% (threshold: ${MEM_THRESHOLD}%)" "CRITICAL"
fi

# ── Disk Check ────────────────────────────────────────────────────────────────
DISK_USAGE=$(df / | awk 'NR==2 {print $5}' | tr -d '%')
if [ -n "$DISK_USAGE" ] && [ "$DISK_USAGE" -gt "$DISK_THRESHOLD" ]; then
  ALERTS="${ALERTS}\nDisk usage at ${DISK_USAGE}% (threshold: ${DISK_THRESHOLD}%)"
  send_alert "Disk usage at ${DISK_USAGE}% (threshold: ${DISK_THRESHOLD}%)" "CRITICAL"
fi

# ── Docker Container Check ────────────────────────────────────────────────────
if command -v docker &>/dev/null; then
  EXPECTED_CONTAINERS="kartela-backend-1 kartela-frontend-1 kartela-postgres-1 kartela-redis-1 kartela-caddy-1"
  for container in $EXPECTED_CONTAINERS; do
    STATUS=$(docker inspect -f '{{.State.Status}}' "$container" 2>/dev/null || echo "missing")
    if [ "$STATUS" != "running" ]; then
      ALERTS="${ALERTS}\nContainer ${container} is ${STATUS} (expected: running)"
      send_alert "Container ${container} is ${STATUS} (expected: running)" "CRITICAL"
    fi
  done
fi

# ── Backend Health Check ──────────────────────────────────────────────────────
HEALTH=$(curl -s -f -o /dev/null -w "%{http_code}" "$HEALTH_URL" 2>/dev/null || echo "000")
if [ "$HEALTH" != "200" ]; then
  ALERTS="${ALERTS}\nBackend health check failed (HTTP ${HEALTH})"
  send_alert "Backend health check failed (HTTP ${HEALTH})" "CRITICAL"
fi

# ── Summary ──────────────────────────────────────────────────────────────────
if [ -z "$ALERTS" ]; then
  echo "[$(date -Is)] OK: All checks passed (CPU: ${CPU_USAGE}%, MEM: ${MEM_USAGE}%, DISK: ${DISK_USAGE}%)"
else
  echo "[$(date -Is)] ALERTS:"
  echo -e "$ALERTS"
fi
