# XOne on the office server (192.168.1.45)

Address: https://192.168.1.45 (and https://xd.resourceportal.com once DNS points at it).
Server: Red Hat Enterprise Linux 9.8. App in `/opt/xone/app`, service `xone`, database `xone` (MySQL 8.4), HTTPS by the existing nginx.

## 1. Make the name work (DNS)

The name `xd.resourceportal.com` is private, so your office DNS must answer it. Add ONE record wherever your office DNS lives
(router admin page, Windows DNS server, Pi-hole, and so on):

| Type | Name | Value |
|---|---|---|
| A | xd.resourceportal.com | 192.168.1.45 |

Router tips: look for "DNS", "Local DNS", "Static DNS", "Host names" or "DNS records" in the router settings (router address is usually
192.168.1.1). Give 192.168.1.45 a fixed address ("DHCP reservation" or "static lease") so it never changes.

For ONE computer only (no DNS change), add this line to its hosts file:
- Mac: `sudo sh -c 'echo "192.168.1.45 xd.resourceportal.com" >> /etc/hosts'`
- Windows (run PowerShell as Administrator): `Add-Content C:\Windows\System32\drivers\etc\hosts "192.168.1.45 xd.resourceportal.com"`

Test: open `https://xd.resourceportal.com`.

## 2. Trust the certificate (so browsers stop warning)

The file is `XOne-Office-CA.crt` (a public certificate, safe to email or share). Install it ONCE per computer or phone.

- **Mac:** double-click the file, Keychain Access opens, add it to "login". Open it, expand "Trust", set "When using this certificate" to
  "Always Trust". Close and enter your password.
- **Windows:** double-click the file, "Install Certificate", "Local Machine" (or "Current User"), "Place all certificates in the following
  store", choose "Trusted Root Certification Authorities", Finish.
- **iPhone/iPad:** send yourself the file, open it, "Install Profile" in Settings, then Settings > General > About > Certificate Trust
  Settings and switch on "XOne Office CA".
- **Android:** Settings > Security > Encryption and credentials > Install a certificate > CA certificate, pick the file.
- **Firefox** has its own list: Settings > Privacy and Security > Certificates > View Certificates > Authorities > Import.

Company-managed computers: ask IT to push the file to the trusted root store.
The certificate is valid until January 2029, and the authority until October 2036.

## 3. Everyday operations (run on your Mac)

- Update the server with the latest code: `bash deploy/redeploy.sh` (see section 4; needs `deploy/grant-sudo.sh` once, `deploy/revoke-sudo.sh` removes the rules).
- Server logs: `ssh -i ~/.ssh/id_ed25519_xone_server amoiz@192.168.1.45 'sudo journalctl -u xone -n 100 --no-pager'`
- Backups: nightly 02:30 UTC in `/opt/xone/backups` (14 days). Restore: `gunzip -c <file>.sql.gz | sudo mysql xone`.
- Scheduled jobs: reminders 09:00 UTC, releases 06:00 UTC, weekly digest Monday 07:00 UTC (`systemctl list-timers 'xone-*'`).
- Settings and secrets live in `/opt/xone/.env` (owner `xone`, mode 600). Restart after changes: `sudo systemctl restart xone`.

## 4. Deploying and rolling back

`bash deploy/redeploy.sh` (run from this repo on your Mac) does, in order: copy the code to the idle slot, dump the database to
`/opt/xone/backups/pre-deploy`, install, build, apply migrations, switch the `/opt/xone/app` symlink to the new slot, restart,
and check `http://127.0.0.1:3000/api/health`. Every step stops the deploy if it fails. The site keeps serving the old build until
the switch, and if the health check fails the script switches back to the old slot and restarts.

- Deploy from a committed tree: the script writes `git describe` into `<slot>/.deployed-commit` and prints it. Add a row to
  `DEPLOYMENTS.md` with that commit.
- Layout: `/opt/xone/app` is a symlink to `/opt/xone/slot-a` or `/opt/xone/slot-b`. The systemd unit must keep referring to
  `/opt/xone/app`. The first run of the new script converts the old single directory into `slot-a` by itself.
- Manual rollback (old build, without the script): `sudo ln -sfn /opt/xone/slot-a /opt/xone/app && sudo systemctl restart xone`
  (use whichever slot is not current; `readlink -f /opt/xone/app` shows the current one). Migrations are not undone; restore the
  pre-deploy dump if a migration must be reverted: `gunzip -c /opt/xone/backups/pre-deploy/<file>.sql.gz | sudo mysql xone`.
- Sudo: `deploy/grant-sudo.sh` installs limited rules (anything as the `xone` user; as root only restart/status/logs of the
  `xone` service and the slot/symlink commands). Rules are listed in that script. `deploy/revoke-sudo.sh` removes them.
- Node: the server must run Node 22 (same as `.nvmrc` and CI). Check with `node -v`.

### Applying pending migrations

Before deploying a build that needs new migrations, confirm what will run: `npx prisma migrate status` on the server from the
idle slot (`sudo -u xone -H bash -c 'set -a; . /opt/xone/.env; set +a; cd /opt/xone/slot-?; npx prisma migrate status'`).
The script applies them with `prisma migrate deploy` after the build succeeds and after the pre-deploy dump is written.
The production list of pending migrations is kept in `DEPLOYMENTS.md`.

## 5. The IT Service Desk on the same host

The desk is a separate app (repo `xone-servicedesk`) that runs on the same server and shares XOne's login cookie. It needs:

**nginx.** Route `/servicedesk` to the desk's port and forward the real host and scheme to both apps; XOne uses these headers
for the login redirect-back and the logout origin check. In the XOne server block:

```nginx
location /servicedesk {
    proxy_pass http://127.0.0.1:3100;   # the desk's port
    proxy_set_header Host              $host;
    proxy_set_header X-Forwarded-Host  $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
}
location / {
    proxy_pass http://127.0.0.1:3000;   # XOne
    proxy_set_header Host              $host;
    proxy_set_header X-Forwarded-Host  $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
}
```

Reload with `sudo nginx -t && sudo systemctl reload nginx`.

The login limit per client address uses the last `X-Forwarded-For` entry, which is the one nginx appends. If another proxy or
load balancer is ever put in front of nginx, that last entry becomes the proxy's address and every login shares one limit. In
that case, set nginx's `real_ip_header` / `set_real_ip_from` so that `$remote_addr` is the real client again.

**Database.** The desk reads identity through the read-only `sd_identity_v1_*` views only. Its MySQL login must never see the
underlying tables (they hold password hashes):

```sql
CREATE USER 'servicedesk'@'localhost' IDENTIFIED BY '<strong password>';
GRANT SELECT ON xone.sd_identity_v1_meta        TO 'servicedesk'@'localhost';
GRANT SELECT ON xone.sd_identity_v1_user        TO 'servicedesk'@'localhost';
GRANT SELECT ON xone.sd_identity_v1_department  TO 'servicedesk'@'localhost';
GRANT SELECT ON xone.sd_identity_v1_unit        TO 'servicedesk'@'localhost';
GRANT SELECT ON xone.sd_identity_v1_admin_role  TO 'servicedesk'@'localhost';
GRANT SELECT ON xone.sd_identity_v1_holiday     TO 'servicedesk'@'localhost';
FLUSH PRIVILEGES;
```

The views are created by XOne's migration `20261015100100_service_desk_identity_views`, so deploy XOne first.

**Secrets.** Both apps must have the same `SESSION_SECRET` in their `.env`, and the desk's `.env` gets the `servicedesk` database
login above, not XOne's. Changing `SESSION_SECRET` signs everyone out of both apps.
