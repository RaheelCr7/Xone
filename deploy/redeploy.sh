#!/usr/bin/env bash
# Updates the XOne server (192.168.1.45) from this Mac: copies the code, installs, migrates, builds, restarts.
# Needs the deploy key (deploy/grant-access.sh) and passwordless sudo (deploy/grant-sudo.sh) to be in place.
# It never touches the server's secrets (/opt/xone/.env), the database contents, or the backups.
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="192.168.1.45"; SERVER_USER="amoiz"; KEY="$HOME/.ssh/id_ed25519_xone_server"
SSH_OPTS=(-i "$KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o LogLevel=ERROR)
remote() { ssh "${SSH_OPTS[@]}" "$SERVER_USER@$HOST" "$@"; }

echo "1/5 Checking access..."
remote 'sudo -n true' || { echo "No passwordless sudo. Run deploy/grant-sudo.sh first."; exit 1; }

echo "2/5 Copying code..."
rsync -a --delete --rsync-path="sudo rsync" -e "ssh ${SSH_OPTS[*]}" \
  --exclude='node_modules' --exclude='.next' --exclude='.git' --exclude='.env' --exclude='.env.*' --exclude='.vercel' \
  --exclude='src/generated' --exclude='.DS_Store' --exclude='.xone' --exclude='.claude' --exclude='.agents' --exclude='.windsurf' \
  --exclude='/*.sql' --exclude='*.csv' --exclude='tsconfig.tsbuildinfo' --exclude='deploy/grant-*.sh' --exclude='deploy/revoke-sudo.sh' \
  ./ "$SERVER_USER@$HOST:/opt/xone/app/"
remote 'sudo chown -R xone:xone /opt/xone/app'

echo "3/5 Installing and migrating the database..."
remote 'cd /opt/xone/app && sudo -u xone -H bash -c "export HOME=/opt/xone; set -a; . /opt/xone/.env; set +a; npm ci --include=dev --no-audit --no-fund >/dev/null 2>&1 && npx prisma migrate deploy 2>&1 | tail -2"'

echo "4/5 Building (the site keeps running the old version until the restart)..."
remote 'cd /opt/xone/app && sudo -u xone -H env -i HOME=/opt/xone PATH=/usr/local/bin:/usr/bin:/bin bash -c "set -a; . /opt/xone/.env; set +a; unset HOSTNAME PORT; npm run build 2>&1 | grep -E \"Compiled|rror|failed\" | head -5; test -f .next/BUILD_ID"'

echo "5/5 Restarting..."
remote 'sudo systemctl restart xone && sleep 4 && curl -s -o /dev/null -w "health: %{http_code}\n" http://127.0.0.1:3000/login'
echo "Done: https://192.168.1.45"
