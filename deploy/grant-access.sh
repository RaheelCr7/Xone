#!/usr/bin/env bash
# One-time step: lets the deployment key on this Mac log in to the XOne server without a password.
# You type the server username and, once, that user's password. Nothing is stored except the public key on the server.
set -euo pipefail

HOST="192.168.1.45"
KEY="$HOME/.ssh/id_ed25519_xone_server"

[ -f "$KEY.pub" ] || { echo "Missing $KEY.pub. Ask Claude to create the key first."; exit 1; }

read -r -p "Username on $HOST: " SERVER_USER
[ -n "$SERVER_USER" ] || { echo "No username entered."; exit 1; }

echo
echo "Installing the key on $SERVER_USER@$HOST. If asked to trust the server, type yes. Then enter the server password."
ssh-copy-id -i "$KEY.pub" -o StrictHostKeyChecking=accept-new "$SERVER_USER@$HOST"

echo
echo "Testing the key-only login..."
if ssh -i "$KEY" -o BatchMode=yes -o IdentitiesOnly=yes "$SERVER_USER@$HOST" 'echo "Key login works on $(hostname)"; sudo -n true 2>/dev/null && echo "Passwordless sudo: yes" || echo "Passwordless sudo: no"'; then
  echo
  echo "Done. Tell Claude the username you used: $SERVER_USER"
else
  echo "The key login did not work. Copy this screen and send it to Claude."
  exit 1
fi
