#!/usr/bin/env bash
# Logical MySQL backup with checksum and retention. Reads DATABASE_URL (mysql://user:pass@host:port/db)
# from the environment or .env. Output goes to $BACKUP_DIR (default .xone/backups, git-ignored).
#   BACKUP_RETAIN_DAYS=14 ./scripts/ops/backup-db.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ -z "${DATABASE_URL:-}" ] && [ -f .env ]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"')"
fi
: "${DATABASE_URL:?DATABASE_URL is not set}"
BACKUP_DIR="${BACKUP_DIR:-.xone/backups}"
RETAIN_DAYS="${BACKUP_RETAIN_DAYS:-14}"
rest="${DATABASE_URL#mysql://}"
creds="${rest%%@*}"; hostdb="${rest#*@}"
user="${creds%%:*}"; pass="${creds#*:}"
hostport="${hostdb%%/*}"; db="${hostdb#*/}"; db="${db%%\?*}"
host="${hostport%%:*}"; port="${hostport#*:}"; [ "$port" = "$hostport" ] && port=3306
mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$BACKUP_DIR/${db}-${stamp}.sql.gz"
MYSQL_PWD="$pass" mysqldump -h "$host" -P "$port" -u "$user" --single-transaction --routines --no-tablespaces "$db" | gzip > "$file"
if command -v sha256sum >/dev/null 2>&1; then sha256sum "$file" > "$file.sha256"; else shasum -a 256 "$file" > "$file.sha256"; fi
find "$BACKUP_DIR" -name "${db}-*.sql.gz*" -mtime "+$RETAIN_DAYS" -delete
echo "backup written: $file ($(du -h "$file" | cut -f1))"
