#!/usr/bin/env bash
set -euo pipefail
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$repo_root"

# Run only against an explicitly named disposable database. This script never
# reads the application's configured DATABASE_URL unless it is passed here.
if [[ "${XONE_MIGRATION_VERIFY:-}" != "true" ]]; then
  echo "Refusing migration verification: set XONE_MIGRATION_VERIFY=true."
  exit 2
fi
if [[ "${NODE_ENV:-}" != "development" && "${NODE_ENV:-}" != "test" ]]; then
  echo "Refusing migration verification: NODE_ENV must explicitly be development or test."
  exit 2
fi
if ! node --import tsx -e 'const { assertDisposableDatabaseUrl } = require("./prisma/verificationDatabase.ts"); try { assertDisposableDatabaseUrl(process.env.DATABASE_URL); } catch (error) { console.error(error.message); process.exit(1); }'; then
  echo "Refusing unsafe database URL: the actual database name must begin xone_verify_."
  exit 2
fi

npx prisma migrate deploy
npx prisma validate
echo "Fresh migration verification completed for disposable database."
