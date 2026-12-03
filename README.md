# XOne (kpi-scorecard)

XOne is the company's internal portal: weekly KPI scorecards and performance reviews, project resource allocation and
forecasting, leave, skills, concerns and an AI assistant over all of it. It is a Next.js 16 app on MySQL via Prisma.

## Run it locally

Requirements: Node 22 (`.nvmrc`), MySQL 8.x (Homebrew `mysql` is fine), npm.

```bash
cp .env.example .env            # then fill in DATABASE_URL and SESSION_SECRET (openssl rand -base64 32)
npm ci                          # also generates the Prisma client
npx prisma migrate deploy       # creates the schema in the database named in DATABASE_URL
npm run db:seed                 # optional: sample org, projects and scores
npm run dev                     # http://localhost:3000 — the first visit creates the first admin account
```

Everything else in `.env.example` is optional (email, AI, the cron secret, error webhook) and documented inline.

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Develop, build for production, serve the build |
| `npm test` | Unit tests (Prisma is mocked; see `src/test/prismaMock.ts`) |
| `npm run test:db` | Real-database scenarios; needs `XONE_DB_TEST_URL` pointing at a disposable `xone_f2_*` database |
| `npm run lint` / `npx tsc --noEmit` | ESLint (includes the module-boundary and "today" rules) and the type check |
| `npm run knip` | Unused files and exports |
| `npx prisma migrate dev --name <change>` | Create a migration after editing `prisma/schema.prisma` (TiDB needs one clause per statement) |

A pre-commit hook (husky + lint-staged) runs ESLint on staged files and the type check. CI (`.github/workflows/ci.yml`)
runs the type checks, lint, both test suites and the build on every push; `bitbucket-pipelines.yml` runs the same
checks on the Bitbucket mirror.

## Where things are

- `src/app` — routes, pages and server actions (`actions.ts` next to the page they serve).
- `src/lib` — domain services. Modules with a public contract: `resource/public.ts`, `performance/public.ts`,
  `skill/public.ts`, `project/public.ts`, `leave/public.ts`. The rules are in `docs/architecture/XONE_MODULE_BOUNDARIES.md`.
- `src/lib/forms.ts`, `src/lib/actionResult.ts`, `src/lib/errors.ts`, `src/lib/env.ts`, `src/lib/dates.ts`, `src/lib/log.ts` —
  the shared primitives for validation, action results, domain errors, configuration, day arithmetic and logging.
- `src/components` — React components; `src/components/ui` are the primitives.
- `prisma/` — schema, migrations and seeds. `scripts/` — operations, imports and demo tooling (see `scripts/README.md`).
- `docs/` — architecture, migration verification, release runbooks (`docs/runbooks/`).

## Deploying

Two production targets exist and are documented in `DEPLOYMENTS.md`: Vercel (TiDB) and the office server
(`deploy/SERVER-GUIDE.md`, deployed with `deploy/redeploy.sh`). Nothing is deployed without the owner's say-so, and every
deployment is recorded there with its commit.

## The IT Service Desk

A separate app (`xone-servicedesk`) on the same host shares XOne's login cookie and reads identity through the
`sd_identity_v1_*` database views. The deployment notes in `deploy/SERVER-GUIDE.md` cover its nginx routing, database grant
and shared secret.
