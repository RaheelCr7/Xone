#!/usr/bin/env bash
# Removes the passwordless sudo that grant-sudo.sh added. Safe to run any time.
set -euo pipefail
ssh -t -i "$HOME/.ssh/id_ed25519_xone_server" -o IdentitiesOnly=yes -o LogLevel=ERROR amoiz@192.168.1.45 \
  "sudo rm -f /etc/sudoers.d/90-xone-deploy && echo 'Passwordless sudo removed.'"
