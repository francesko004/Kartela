#!/bin/bash
# =============================================================================
# KARTELA.AL — PRODUCTION DEPLOYMENT SCRIPT
# =============================================================================
# Run this on your VPS after cloning the repo.
#
# Usage:
#   chmod +x deploy.sh
#   ./deploy.sh
# =============================================================================

set -euo pipefail
# Files created here (.env, backups) contain secrets / PHI: keep them private.
umask 077

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

PROJECT_DIR="/opt/kartela"
ENV_FILE="$PROJECT_DIR/.env"
COMPOSE_FILE="$PROJECT_DIR/docker-compose.prod.yml"

echo -e "${BLUE}=== Kartela.al Production Deploy ===${NC}"
echo ""

# 1. Check prerequisites
if ! command -v docker &> /dev/null; then
    echo -e "${RED}Docker is not installed. Install it first:${NC}"
    echo "  sudo apt update && sudo apt install -y docker.io docker-compose-plugin"
    exit 1
fi

if ! command -v openssl &> /dev/null; then
    echo -e "${RED}OpenSSL is not installed. Install it first:${NC}"
    echo "  sudo apt install -y openssl"
    exit 1
fi

# 2. Create project directory
mkdir -p "$PROJECT_DIR"

# 3. Generate or verify .env file
if [ -f "$ENV_FILE" ]; then
    echo -e "${YELLOW}Existing .env found at $ENV_FILE${NC}"
    read -p "Regenerate secrets? (y/N): " regen
    if [[ "$regen" =~ ^[Yy]$ ]]; then
        GENERATE_SECRETS=true
    else
        GENERATE_SECRETS=false
    fi
else
    echo -e "${YELLOW}No .env file found. Creating one...${NC}"
    GENERATE_SECRETS=true
fi

if [ "$GENERATE_SECRETS" = true ]; then
    echo -e "${BLUE}Generating strong secrets...${NC}"
    JWT_SECRET=$(openssl rand -base64 32)
    REFRESH_SECRET=$(openssl rand -base64 32)
    ADMIN_SECRET=$(openssl rand -base64 32)
    CRON_SEC=$(openssl rand -hex 24)
    PRESCRIPTION_KEY=$(openssl rand -base64 32)
    MFA_KEY=$(openssl rand -base64 32)
    DB_PASSWORD=$(openssl rand -hex 16)
    REDIS_PASS=$(openssl rand -hex 16)

    # Write .env file
    cat > "$ENV_FILE" <<EOF
# === KARTELA.AL PRODUCTION ENVIRONMENT ===
# Generated: $(date)

# Backend
NODE_ENV=production
PORT=4000
DATABASE_URL=postgresql://kartela:${DB_PASSWORD}@postgres:5432/kartela_emr?schema=public
REDIS_PASSWORD=${REDIS_PASS}
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_URL=redis://:${REDIS_PASS}@redis:6379
FRONTEND_ORIGIN=https://app.kartela.al
JWT_SECRET=${JWT_SECRET}
REFRESH_JWT_SECRET=${REFRESH_SECRET}
# FIXED 2026-12-21 (Phase 0 OPS-H1): docker-compose.prod.yml hard-requires these;
# their absence aborted fresh deployments with "must be set" errors.
ADMIN_JWT_SECRET=${ADMIN_SECRET}
CRON_SECRET=${CRON_SEC}
PRESCRIPTION_SIGNING_KEY=${PRESCRIPTION_KEY}
MFA_ENCRYPTION_KEY=${MFA_KEY}
FISCALIZATION_PROVIDER=stub
SIGNATURE_PROVIDER=local
SMS_PROVIDER=stub
STORAGE_PROVIDER=local

# SMTP — configure with your provider credentials.
# FIXED 2026-12-21 (Phase 0 OPS-H1): written as literal values, because Compose
# does not expand ${VAR:-default} templates inside the .env file itself.
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=CHANGE_ME_SMTP_USER
SMTP_PASS=CHANGE_ME_SMTP_PASS
SMTP_FROM=noreply@kartela.al

# Rate Limiting
RATE_LIMIT_GENERAL_MAX=200
RATE_LIMIT_AUTH_MAX=15
RATE_LIMIT_WINDOW_MS=900000

# PokPay — fill in with your merchant credentials (leave empty to keep
# checkout/webhook disabled; the webhook fails closed without a secret).
POKPAY_ENV=staging
POKPAY_KEY_ID=
POKPAY_KEY_SECRET=
POKPAY_MERCHANT_ID=
POKPAY_WEBHOOK_SECRET=

# Google OAuth (optional; fill both to enable social login)
GOOGLE_CLIENT_ID=
NEXT_PUBLIC_GOOGLE_CLIENT_ID=

# Frontend
NEXT_PUBLIC_API_URL=https://api.kartela.al/api/v1
NEXT_PUBLIC_ENABLE_DEMO_ACCOUNTS=false

# Docker / Production
POSTGRES_USER=kartela
POSTGRES_PASSWORD=${DB_PASSWORD}
POSTGRES_DB=kartela_emr
APP_DOMAIN=app.kartela.al
API_DOMAIN=api.kartela.al
EOF

    echo -e "${GREEN}✓ .env created with new secrets${NC}"
    echo ""
    echo -e "${YELLOW}IMPORTANT: Save these secrets in a password manager!${NC}"
    echo "  Secrets have been written to $PROJECT_DIR/.env"
    echo "  NEVER share or print the .env file contents."
    echo ""
fi

# Secrets file must never be group/world readable.
chmod 600 "$ENV_FILE" 2>/dev/null || true

# 4. Copy compose file if not exists
if [ ! -f "$COMPOSE_FILE" ]; then
    if [ -f "$PROJECT_DIR/docker-compose.prod.yml" ]; then
        echo -e "${GREEN}✓ docker-compose.prod.yml exists${NC}"
    else
        echo -e "${RED}docker-compose.prod.yml not found in $PROJECT_DIR${NC}"
        echo "Make sure you cloned the repo to $PROJECT_DIR"
        exit 1
    fi
fi

# 5. Pull latest images / build
echo -e "${BLUE}Building production images...${NC}"
cd "$PROJECT_DIR"
BACKEND_IMAGE="kartela-backend"
FRONTEND_IMAGE="kartela-frontend"
# Keep the currently-running images so a failed health gate can roll back.
if docker image inspect "$BACKEND_IMAGE:latest" >/dev/null 2>&1; then
    docker tag "$BACKEND_IMAGE:latest" "$BACKEND_IMAGE:previous"
fi
if docker image inspect "$FRONTEND_IMAGE:latest" >/dev/null 2>&1; then
    docker tag "$FRONTEND_IMAGE:latest" "$FRONTEND_IMAGE:previous"
fi
docker compose -f docker-compose.prod.yml pull 2>/dev/null || true
docker compose -f docker-compose.prod.yml build --no-cache

# 6. Read DB owner credentials (never printed) and start data services first.
# Migrations are DDL and MUST run as the database OWNER, not as the non-superuser
# application role that DATABASE_URL points at after the RLS cutover
# (see docs/RLS_ROLLOUT.md section 10). Build the owner URL from the .env values.
MIG_POSTGRES_USER=$(grep -E '^POSTGRES_USER=' "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
MIG_POSTGRES_PASSWORD=$(grep -E '^POSTGRES_PASSWORD=' "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
MIG_POSTGRES_DB=$(grep -E '^POSTGRES_DB=' "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'")
MIGRATION_DATABASE_URL="postgresql://${MIG_POSTGRES_USER:-kartela}:${MIG_POSTGRES_PASSWORD}@postgres:5432/${MIG_POSTGRES_DB:-kartela_emr}"

echo -e "${BLUE}Starting data services...${NC}"
docker compose -f docker-compose.prod.yml up -d postgres redis
for i in $(seq 1 30); do
    if docker compose -f docker-compose.prod.yml exec -T postgres \
         pg_isready -U "${MIG_POSTGRES_USER:-kartela}" -d "${MIG_POSTGRES_DB:-kartela_emr}" >/dev/null 2>&1; then
        break
    fi
    sleep 1
done

# 7. Pre-deploy backup (must succeed before any schema change).
echo -e "${BLUE}Taking pre-deploy database backup...${NC}"
BACKUP_DIR="$PROJECT_DIR/backups"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/kartela_db_predeploy_$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
docker compose -f docker-compose.prod.yml exec -T postgres \
    pg_dump -U "${MIG_POSTGRES_USER:-kartela}" -d "${MIG_POSTGRES_DB:-kartela_emr}" | gzip > "$BACKUP_FILE"
if [ ! -s "$BACKUP_FILE" ] || ! gunzip -t "$BACKUP_FILE"; then
    echo -e "${RED}Pre-deploy backup failed validation; aborting before migration.${NC}"
    rm -f "$BACKUP_FILE"
    exit 1
fi
echo -e "${GREEN}✓ Pre-deploy backup: $BACKUP_FILE${NC}"

# Roll the app containers back to :previous if the switch or health gate fails.
# Database migrations are NOT reverted; the pre-deploy backup is the restore point.
rollback() {
    local reason="$1" ok=0
    echo -e "${RED}✗ $reason — rolling app images back to :previous${NC}" >&2
    if docker image inspect "$BACKEND_IMAGE:previous" >/dev/null 2>&1; then
        docker tag "$BACKEND_IMAGE:previous" "$BACKEND_IMAGE:latest"
        if docker image inspect "$FRONTEND_IMAGE:previous" >/dev/null 2>&1; then
            docker tag "$FRONTEND_IMAGE:previous" "$FRONTEND_IMAGE:latest"
        fi
        docker compose -f docker-compose.prod.yml up -d backend frontend || true
        for _ in $(seq 1 15); do
            if [ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost/api/v1/health/ready || true)" = "200" ]; then
                ok=1
                break
            fi
            sleep 2
        done
        if [ "$ok" = "1" ]; then
            echo -e "${YELLOW}Rollback healthy: previous app images are serving again.${NC}" >&2
        else
            echo -e "${RED}WARNING: previous images restarted but readiness is still failing.${NC}" >&2
        fi
        echo -e "${YELLOW}NOTE: database migrations were NOT reverted. Pre-deploy backup: $BACKUP_FILE${NC}" >&2
    else
        echo -e "${RED}No :previous image available — manual intervention required (backup: $BACKUP_FILE)${NC}" >&2
    fi
    exit 1
}

# 8. Run migrations in a one-off backend container BEFORE switching app traffic.
echo -e "${BLUE}Running database migrations...${NC}"
MIGRATE_CMD=(docker compose -f docker-compose.prod.yml run --rm --no-deps -T \
    -e "DATABASE_URL=$MIGRATION_DATABASE_URL" \
    backend npx prisma migrate deploy --schema=./prisma/schema.prisma)
if ! "${MIGRATE_CMD[@]}"; then
    echo -e "${YELLOW}Migration command failed. Retrying in 10s...${NC}"
    sleep 10
    "${MIGRATE_CMD[@]}"
fi

# 9. Switch application containers to the newly built images.
echo -e "${BLUE}Starting application services...${NC}"
if ! docker compose -f docker-compose.prod.yml up -d; then
    rollback "app container switch failed"
fi

# 10. Seed demo accounts (optional - disabled by default for production)
if [ "${SEED_DEMO_ACCOUNTS:-false}" = "true" ]; then
    echo -e "${BLUE}Seeding demo accounts...${NC}"
    docker compose -f docker-compose.prod.yml exec -T backend npx ts-node --project tsconfig.seed.json scripts/seed-demo-accounts.ts || {
        echo -e "${YELLOW}Seed failed. You can run it manually later:${NC}"
        echo "  docker compose -f docker-compose.prod.yml exec backend npx ts-node --project tsconfig.seed.json scripts/seed-demo-accounts.ts"
    }
else
    echo -e "${YELLOW}Skipping demo account seeding. Set SEED_DEMO_ACCOUNTS=true to enable.${NC}"
fi

# 11. Health check (retry; fail the deploy if either check stays down)
echo -e "${BLUE}Checking service health...${NC}"
wait_http() {
    local url="$1" tries="${2:-15}" code="000"
    for _ in $(seq 1 "$tries"); do
        code=$(curl -s -o /dev/null -w "%{http_code}" "$url" || true)
        [ "$code" = "200" ] && break
        sleep 2
    done
    printf '%s' "$code"
}
HEALTH_STATUS=$(wait_http http://localhost/api/v1/health/live 15)
READY_STATUS=$(wait_http http://localhost/api/v1/health/ready 15)
if [ "$HEALTH_STATUS" = "200" ] && [ "$READY_STATUS" = "200" ]; then
    echo -e "${GREEN}✓ Backend live + readiness checks passed (HTTP 200)${NC}"
else
    echo -e "${RED}✗ Health check failed (live=$HEALTH_STATUS ready=$READY_STATUS).${NC}"
    echo "Check logs: docker compose -f docker-compose.prod.yml logs backend"
    rollback "health check failed (live=$HEALTH_STATUS ready=$READY_STATUS)"
fi

# 12. Summary
echo ""
echo -e "${GREEN}=== DEPLOYMENT COMPLETE ===${NC}"
echo ""
if [ "${SEED_DEMO_ACCOUNTS:-false}" = "true" ]; then
    # SECURITY (Phase 0): demo seed credentials are NEVER echoed to deploy output.
    # Seeding demo accounts into production is unsafe; warn loudly instead of
    # printing the well-known Password123! logins.
    echo -e "${RED}================================================================${NC}"
    echo -e "${RED}WARNING: Demo accounts were seeded into a PRODUCTION database.${NC}"
    echo -e "${RED}Demo seed credentials must NEVER be used in production and must${NC}"
    echo -e "${RED}never be printed or distributed. Delete or rotate the demo${NC}"
    echo -e "${RED}accounts as soon as possible and review access logs.${NC}"
    echo -e "${RED}================================================================${NC}"
    echo ""
fi
echo "Next steps:"
echo "  1. Configure DNS A records for app.kartela.al and api.kartela.al → <your-vps-ip>"
echo "  2. Configure SMTP settings in $ENV_FILE"
echo "  3. Configure PokPay credentials in $ENV_FILE"
echo "  4. Set up firewall: sudo ufw allow 22,80,443 && sudo ufw enable"
echo "  5. Configure off-site backups: set AWS_S3_BUCKET or RCLONE_REMOTE in $ENV_FILE"
echo ""
echo "Useful commands:"
echo "  View logs:    docker compose -f docker-compose.prod.yml logs -f backend"
echo "  Restart:      docker compose -f docker-compose.prod.yml restart"
echo "  Stop:         docker compose -f docker-compose.prod.yml down"
echo ""
