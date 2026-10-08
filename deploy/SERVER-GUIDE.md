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

- Update the server with the latest code: `bash deploy/redeploy.sh` (needs `deploy/grant-sudo.sh` first, then `deploy/revoke-sudo.sh` after).
- Server logs: `ssh -i ~/.ssh/id_ed25519_xone_server amoiz@192.168.1.45 'sudo journalctl -u xone -n 100 --no-pager'`
- Backups: nightly 02:30 UTC in `/opt/xone/backups` (14 days). Restore: `gunzip -c <file>.sql.gz | sudo mysql xone`.
- Scheduled jobs: reminders 09:00 UTC, releases 06:00 UTC, weekly digest Monday 07:00 UTC (`systemctl list-timers 'xone-*'`).
- Settings and secrets live in `/opt/xone/.env` (owner `xone`, mode 600). Restart after changes: `sudo systemctl restart xone`.
