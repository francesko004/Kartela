#!/usr/bin/env bash
set -euo pipefail
# Backups contain PHI/secrets: create them owner-only (0600) in a 0700 dir.
umask 077

PROJECT_DIR="${PROJECT_DIR:-/opt/kartela}"
ENV_FILE="$PROJECT_DIR/.env"
BACKUP_DIR="${BACKUP_DIR:-$PROJECT_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
DB_BACKUP="$BACKUP_DIR/kartela_db_$TIMESTAMP.sql.gz"
UPLOADS_BACKUP="$BACKUP_DIR/kartela_uploads_$TIMESTAMP.tar.gz"

get_env() {
  local key="$1"
  local default="${2:-}"
  local value=""
  if [ -f "$ENV_FILE" ]; then
    value=$(grep -E "^${key}=" "$ENV_FILE" | tail -1 | cut -d= -f2- \
      | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" || true)
  fi
  printf '%s' "${value:-$default}"
}

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: .env not found at $ENV_FILE" >&2
  exit 1
fi

DB_USER="${POSTGRES_USER:-$(get_env POSTGRES_USER kartela)}"
DB_NAME="${POSTGRES_DB:-$(get_env POSTGRES_DB kartela_emr)}"
AWS_S3_BUCKET="${AWS_S3_BUCKET:-$(get_env AWS_S3_BUCKET)}"
RCLONE_REMOTE="${RCLONE_REMOTE:-$(get_env RCLONE_REMOTE)}"
BACKUP_UPLOAD_COMMAND="${BACKUP_UPLOAD_COMMAND:-$(get_env BACKUP_UPLOAD_COMMAND)}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-$(docker ps --format '{{.Names}}' | grep -m1 'kartela.*postgres' || true)}"
UPLOADS_VOLUME="${UPLOADS_VOLUME:-kartela_uploads_data}"

if [ -z "$POSTGRES_CONTAINER" ]; then
  echo "ERROR: postgres container not found" >&2
  exit 1
fi

echo "Starting Kartela backup at $(date -Is)"
echo "Database: $DB_NAME, container: $POSTGRES_CONTAINER"

docker exec "$POSTGRES_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner --no-privileges | gzip -9 > "$DB_BACKUP"

if [ ! -s "$DB_BACKUP" ]; then
  echo "ERROR: database backup is empty" >&2
  rm -f "$DB_BACKUP"
  exit 1
fi

DB_SIZE=$(du -h "$DB_BACKUP" | awk '{print $1}')
echo "Database backup OK: $DB_BACKUP ($DB_SIZE)"

if docker volume inspect "$UPLOADS_VOLUME" >/dev/null 2>&1; then
  # Run tar as the invoking user so the archive is readable/uploadable (0600).
  docker run --rm --user "$(id -u):$(id -g)" \
    -v "$UPLOADS_VOLUME":/uploads:ro -v "$BACKUP_DIR":/backup alpine:3.20 \
    sh -c "cd /uploads && tar -czf /backup/$(basename "$UPLOADS_BACKUP") ." || {
      echo "WARNING: uploads backup failed" >&2
      rm -f "$UPLOADS_BACKUP"
    }
  [ -s "$UPLOADS_BACKUP" ] && echo "Uploads backup OK: $UPLOADS_BACKUP ($(du -h "$UPLOADS_BACKUP" | awk '{print $1}'))"
else
  echo "WARNING: uploads volume '$UPLOADS_VOLUME' not found; uploads were NOT backed up (set UPLOADS_VOLUME if the Compose project name differs)" >&2
fi

upload_file() {
  local file="$1"
  [ -s "$file" ] || return 0

  if [ -n "$AWS_S3_BUCKET" ]; then
    command -v aws >/dev/null 2>&1 || {
      echo "ERROR: AWS_S3_BUCKET is set but the 'aws' CLI is not installed" >&2
      return 1
    }
    aws s3 cp "$file" "s3://$AWS_S3_BUCKET/kartela/backups/$(basename "$file")"
  elif [ -n "$RCLONE_REMOTE" ]; then
    command -v rclone >/dev/null 2>&1 || {
      echo "ERROR: RCLONE_REMOTE is set but the 'rclone' CLI is not installed" >&2
      return 1
    }
    rclone copy "$file" "$RCLONE_REMOTE:backups/kartela/"
  elif [ -n "$BACKUP_UPLOAD_COMMAND" ]; then
    BACKUP_FILE="$file" bash -lc "$BACKUP_UPLOAD_COMMAND"
  else
    echo "WARNING: no offsite backup configured (set AWS_S3_BUCKET, RCLONE_REMOTE, or BACKUP_UPLOAD_COMMAND in $ENV_FILE)" >&2
    return 0
  fi
}

upload_file "$DB_BACKUP"
[ -s "$UPLOADS_BACKUP" ] && upload_file "$UPLOADS_BACKUP"

find "$BACKUP_DIR" -type f \( -name 'kartela_db_*.sql.gz' -o -name 'kartela_uploads_*.tar.gz' \) -mtime +"$RETENTION_DAYS" -delete

echo "Backup completed at $(date -Is)"
