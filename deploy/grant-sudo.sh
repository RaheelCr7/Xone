#!/usr/bin/env bash
# One-time step: gives the deploy user passwordless sudo on the XOne server so the setup can run unattended.
# You type the server user's password once (sudo asks for it on the server). Claude removes this again at the end,
# or you can remove it any time with deploy/revoke-sudo.sh.
set -euo pipefail

HOST="192.168.1.45"
SERVER_USER="amoiz"
KEY="$HOME/.ssh/id_ed25519_xone_server"
FILE="/etc/sudoers.d/90-xone-deploy"

echo "Enabling passwordless sudo for $SERVER_USER on $HOST."
echo "When asked for a password, type the password of $SERVER_USER on the server."
echo

ssh -t -i "$KEY" -o IdentitiesOnly=yes -o LogLevel=ERROR "$SERVER_USER@$HOST" \
  "echo '$SERVER_USER ALL=(ALL) NOPASSWD:ALL' | sudo tee $FILE >/dev/null \
   && sudo chmod 440 $FILE \
   && { sudo visudo -cf $FILE >/dev/null && echo 'Passwordless sudo is on for $SERVER_USER.'; } \
   || { echo 'Could not enable it, undoing.'; sudo rm -f $FILE; exit 1; }"
