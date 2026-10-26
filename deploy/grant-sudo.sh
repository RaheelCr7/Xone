#!/usr/bin/env bash
# Gives the deploy user the few passwordless sudo rights that deploy/redeploy.sh needs, and nothing else:
#   - run anything as the app user `xone` (copy files, build, migrate, back up)
#   - as root: restart/inspect the `xone` service, read its logs, and manage the two deploy slots and the symlink
# Run deploy/revoke-sudo.sh to remove the rules. Re-run this script whenever redeploy.sh needs a new rule.
set -euo pipefail

HOST="192.168.1.45"; SERVER_USER="amoiz"; KEY="$HOME/.ssh/id_ed25519_xone_server"
FILE="/etc/sudoers.d/90-xone-deploy"

echo "Installing the limited deploy sudo rules for $SERVER_USER on $HOST."
echo "When asked for a password, type the password of $SERVER_USER on the server."
echo

# One rule per line; a colon in the chown argument must be escaped in sudoers.
RULES=(
  "$SERVER_USER ALL=(xone) NOPASSWD: ALL"
  "$SERVER_USER ALL=(root) NOPASSWD: /usr/bin/systemctl restart xone, /usr/bin/systemctl is-enabled xone, /usr/bin/systemctl status xone, /usr/bin/systemctl status xone *"
  "$SERVER_USER ALL=(root) NOPASSWD: /usr/bin/journalctl -u xone, /usr/bin/journalctl -u xone *"
  "$SERVER_USER ALL=(root) NOPASSWD: /usr/bin/mkdir -p /opt/xone/slot-a, /usr/bin/mkdir -p /opt/xone/slot-b, /usr/bin/mkdir -p /opt/xone/backups/pre-deploy"
  "$SERVER_USER ALL=(root) NOPASSWD: /usr/bin/chown xone\\:xone /opt/xone/slot-a, /usr/bin/chown xone\\:xone /opt/xone/slot-b, /usr/bin/chown xone\\:xone /opt/xone/backups/pre-deploy"
  "$SERVER_USER ALL=(root) NOPASSWD: /usr/bin/mv /opt/xone/app /opt/xone/slot-a, /usr/bin/ln -sfn /opt/xone/slot-a /opt/xone/app, /usr/bin/ln -sfn /opt/xone/slot-b /opt/xone/app"
)
CONTENT="$(printf '%s\n' "${RULES[@]}")"

ssh -t -i "$KEY" -o IdentitiesOnly=yes -o LogLevel=ERROR "$SERVER_USER@$HOST" \
  "printf '%s\n' $(printf '%q' "$CONTENT") | sudo tee $FILE >/dev/null \
   && sudo chmod 440 $FILE \
   && { sudo visudo -cf $FILE >/dev/null && echo 'Limited deploy sudo rules are in place.'; } \
   || { echo 'The rules did not validate, undoing.'; sudo rm -f $FILE; exit 1; }"
