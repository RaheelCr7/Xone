import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";

// Typed from createClient() so the global omit below is reflected in query result types.
const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createClient> | undefined;
};

function buildAdapter(): PrismaMariaDb {
  const { DATABASE_URL: databaseUrl, DATABASE_SSL: useTls } = getEnv();

  // Hosted MySQL (TiDB Serverless, Aiven, etc.) requires TLS. Local dev against
  // a plain Homebrew MySQL instance does not, so this only activates when the
  // deployment target explicitly opts in via DATABASE_SSL.
  if (!useTls) {
    return new PrismaMariaDb(databaseUrl);
  }

  const url = new URL(databaseUrl);
  return new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 4000,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    ssl: { minVersion: "TLSv1.2" },
    // Serverless functions can spin up many concurrent instances, each with
    // its own pool — keep pools small so we don't exhaust the DB's max
    // connection count under load.
    connectionLimit: 3,
    // The driver's default connect timeout (~1s) isn't enough for a TLS
    // handshake to a remote gateway (e.g. TiDB Serverless) — without this,
    // the pool fails to even initialize and every query times out.
    connectTimeout: 15000,
    // TiDB rejects SERIALIZABLE transactions unless this is set; the app requests them in many places.
    initSql: "SET SESSION tidb_skip_isolation_level_check = 1",
  });
}

function createClient() {
  // The profile picture blob is never loaded unless a query selects it explicitly (the image route does).
  return new PrismaClient({ adapter: buildAdapter(), omit: { user: { profileImage: true } } });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
