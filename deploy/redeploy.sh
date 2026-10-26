#!/usr/bin/env bash
# Updates the XOne office server (192.168.1.45) from this Mac.
#
# Flow:  backup DB -> copy code to the idle slot -> install -> build -> migrate -> switch -> restart -> health check.
# The live site keeps serving the old build until the switch. If the health check fails, the old slot is put back
# and the service restarted, so a broken build never stays live. Every step aborts the deploy when it fails.
#
# Server layout (created on the first run): /opt/xone/app is a symlink to the active slot, /opt/xone/slot-a or
# /opt/xone/slot-b. The idle slot receives the new code. Pre-deploy database backups go to /opt/xone/backups/pre-deploy.
#
# Needs the deploy key (deploy/grant-access.sh) and the limited sudo rules (deploy/grant-sudo.sh).
# It never touches the server's secrets (/opt/xone/.env), the database contents, or the nightly backups.
#
# Options (environment variables):
#   DEPLOY_SKIP_BACKUP=1   skip the pre-deploy database dump (only when you know a fresh backup exists)
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="192.168.1.45"; SERVER_USER="amoiz"; KEY="$HOME/.ssh/id_ed25519_xone_server"
BASE="/opt/xone"; APP="$BASE/app"; SLOT_A="$BASE/slot-a"; SLOT_B="$BASE/slot-b"; PRE_BACKUPS="$BASE/backups/pre-deploy"
SSH_OPTS=(-i "$KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o LogLevel=ERROR)
remote() { ssh "${SSH_OPTS[@]}" "$SERVER_USER@$HOST" "$@"; }
# Runs a bash script (stdin) on the server as the xone user, with /opt/xone/.env loaded. Any failing command aborts.
as_xone() { remote "sudo -n -u xone -H bash -c 'set -euo pipefail; export HOME=$BASE; set -a; . $BASE/.env; set +a; bash -s'" ; }

COMMIT="$(git describe --always --dirty --long 2>/dev/null || echo unknown)"
if [[ "$COMMIT" == *-dirty ]]; then
  echo "Warning: the working tree has uncommitted changes. The server will record '$COMMIT'; commit first for a traceable deploy."
fi

echo "1/8 Checking access..."
remote 'sudo -n -u xone true' || { echo "Cannot run commands as the xone user. Run deploy/grant-sudo.sh first."; exit 1; }
remote 'sudo -n /usr/bin/systemctl is-enabled xone >/dev/null' || { echo "Missing the systemctl sudo rule. Run deploy/grant-sudo.sh again (it was updated)."; exit 1; }

echo "2/8 Preparing the slots..."
# Converts the original single-directory layout on first use, then reports ACTIVE and IDLE.
SLOTS="$(remote bash -s <<EOS
set -euo pipefail
if [ ! -L "$APP" ] && [ -d "$APP" ]; then
  sudo -n /usr/bin/mv "$APP" "$SLOT_A"
  sudo -n /usr/bin/ln -sfn "$SLOT_A" "$APP"
fi
sudo -n /usr/bin/mkdir -p "$SLOT_A"; sudo -n /usr/bin/chown xone:xone "$SLOT_A"
sudo -n /usr/bin/mkdir -p "$SLOT_B"; sudo -n /usr/bin/chown xone:xone "$SLOT_B"
sudo -n /usr/bin/mkdir -p "$PRE_BACKUPS"; sudo -n /usr/bin/chown xone:xone "$PRE_BACKUPS"
active="\$(readlink -f "$APP")"
case "\$active" in
  "$SLOT_A") echo "$SLOT_A $SLOT_B" ;;
  "$SLOT_B") echo "$SLOT_B $SLOT_A" ;;
  *) echo "Unexpected layout: $APP -> \$active" >&2; exit 1 ;;
esac
EOS
)"
ACTIVE="${SLOTS% *}"; IDLE="${SLOTS#* }"
echo "    active: $ACTIVE   idle (target): $IDLE"

echo "3/8 Copying code to the idle slot..."
rsync -a --delete --rsync-path="sudo -n -u xone rsync" -e "ssh ${SSH_OPTS[*]}" \
  --exclude='node_modules' --exclude='.next' --exclude='.git' --exclude='.env' --exclude='.env.*' --exclude='.vercel' \
  --exclude='src/generated' --exclude='.DS_Store' --exclude='.xone' --exclude='.claude' --exclude='.agents' --exclude='.windsurf' \
  --exclude='/*.sql' --exclude='*.csv' --exclude='*.tsbuildinfo' --exclude='deploy/grant-*.sh' --exclude='deploy/revoke-sudo.sh' \
  ./ "$SERVER_USER@$HOST:$IDLE/"
as_xone <<EOS
printf '%s\n' "$COMMIT" > "$IDLE/.deployed-commit"
EOS

if [ "${DEPLOY_SKIP_BACKUP:-0}" = "1" ]; then
  echo "4/8 Skipping the database backup (DEPLOY_SKIP_BACKUP=1)."
else
  echo "4/8 Backing up the database (before any migration runs)..."
  as_xone <<EOS
cd "$IDLE" && BACKUP_DIR="$PRE_BACKUPS" BACKUP_RETAIN_DAYS=30 bash scripts/ops/backup-db.sh
EOS
fi

echo "5/8 Installing and building in the idle slot (the site keeps running the old build)..."
as_xone <<EOS
cd "$IDLE"
npm ci --include=dev --no-audit --no-fund >/dev/null 2>&1
unset HOSTNAME PORT
npm run build 2>&1 | tail -25
test -f .next/BUILD_ID
EOS

echo "6/8 Applying database migrations..."
as_xone <<EOS
cd "$IDLE" && npx prisma migrate deploy
EOS

echo "7/8 Switching to the new build and restarting..."
remote "sudo -n /usr/bin/ln -sfn '$IDLE' '$APP' && sudo -n /usr/bin/systemctl restart xone"

echo "8/8 Health check..."
healthy=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  sleep 3
  if body="$(remote 'curl -fsS --max-time 5 http://127.0.0.1:3000/api/health' 2>/dev/null)"; then
    echo "    $body"; healthy=1; break
  fi
done
if [ "$healthy" != "1" ]; then
  echo "Health check failed. Rolling back to $ACTIVE..."
  remote "sudo -n /usr/bin/ln -sfn '$ACTIVE' '$APP' && sudo -n /usr/bin/systemctl restart xone" || true
  remote 'sudo -n /usr/bin/journalctl -u xone -n 60 --no-pager' || true
  echo "Rolled back. Note: database migrations from this deploy stay applied (they are additive by convention)."
  exit 1
fi
echo "Done: https://192.168.1.45  (commit $COMMIT, slot $IDLE). Add a row to DEPLOYMENTS.md."
