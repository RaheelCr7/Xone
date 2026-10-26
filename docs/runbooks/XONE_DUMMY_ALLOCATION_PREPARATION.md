# XOne Dummy Allocation Completion

The local `kpi_scorecard` database was backed up, reset, migrated, and seeded for a demo allocation effective 2026-09-24. It now contains 45 restored original accounts, 87 synthetic `demo_<employeeId>` resources, one `demo_admin`, nine projects, and 74 assignments. Thirteen known demo resources remain unassigned. The second migration run skipped all 74 existing assignments.

The authoritative completion record is [XONE_MAIN_ALLOCATION_MIGRATION_RESULT.md](XONE_MAIN_ALLOCATION_MIGRATION_RESULT.md), with exact database reconciliation in [main-allocation-active-verification.json](main-allocation-active-verification.json). Backup and demo-administrator credentials remain private under `.xone/backups/`.

To see the accounts, sign in again after the reset and open `http://localhost:3001/admin/users`; allocations are at `http://localhost:3001/resources`. `/me` only shows the signed-in user's scorecard.
