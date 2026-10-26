// Read-only: connects exactly like src/lib/prisma.ts does for hosted DBs and runs SELECT 1.
import mariadb from "mariadb";

const url = new URL(process.env.DATABASE_URL ?? "");
console.log(`host=${url.hostname} port=${url.port} user=${decodeURIComponent(url.username).replace(/^(.{4}).*(\..*)$/, "$1…$2")} db=${url.pathname.slice(1)}`);
const started = Date.now();
try {
  const conn = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || 4000),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    ssl: { minVersion: "TLSv1.2" },
    connectTimeout: 15000,
  });
  const rows = await conn.query("SELECT 1 AS ok");
  console.log("CONNECTED", JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? Number(v) : v)), `${Date.now() - started}ms`);
  const col = await conn.query("SELECT COUNT(*) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'Project' AND column_name = 'hopUserId'");
  const users = await conn.query("SELECT COUNT(*) AS c FROM `User`");
  const migs = await conn.query("SELECT COUNT(*) AS c, MAX(migration_name) AS latest FROM _prisma_migrations");
  console.log(`Project.hopUserId present: ${Number(col[0].c) === 1} | users: ${users[0].c} | migrations: ${migs[0].c} (latest ${migs[0].latest})`);
  const need = [["Department", "hodId"], ["Department", "active"], ["Department", "kind"], ["Project", "hopUserId"], ["User", "jobTitle"]];
  for (const [t, c] of need) {
    const r = await conn.query("SELECT COUNT(*) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?", [t, c]);
    console.log(`  column ${t}.${c}: ${Number(r[0].c) === 1 ? "present" : "MISSING"}`);
  }
  const tabs = await conn.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('ProjectDepartment','UserProjectScope')");
  console.log(`  tables ProjectDepartment/UserProjectScope present: ${tabs.map((x) => x.t).join(", ") || "none"}`);
  const dbs = await conn.query("SELECT schema_name AS d FROM information_schema.schemata WHERE schema_name NOT IN ('mysql','information_schema','performance_schema','metrics_schema','sys','INFORMATION_SCHEMA')");
  console.log(`  databases in this cluster: ${dbs.map((x) => x.d).join(", ")}`);
  const cur = await conn.query("SELECT DATABASE() AS d");
  console.log(`  current database: ${cur[0].d}`);
  await conn.end();
} catch (err) {
  console.log("FAILED", err.code ?? "", err.errno ?? "", err.message, `${Date.now() - started}ms`);
}
