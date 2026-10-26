// Read-only: compares row counts per table and "only in local / only in production" keys for key tables.
// Usage: LOCAL_URL="mysql://..." PROD_URL="mysql://..." node scripts/ops/db-compare.mjs
import mariadb from "mariadb";

function open(label, raw) {
  const url = new URL(raw);
  const hosted = !["localhost", "127.0.0.1"].includes(url.hostname);
  return mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || (hosted ? 4000 : 3306)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    ...(hosted ? { ssl: { minVersion: "TLSv1.2" } } : {}),
    connectTimeout: 20000,
  }).then((c) => { console.log(`${label}: ${url.hostname}/${url.pathname.slice(1)}`); return c; });
}

const KEYS = [
  ["User", "username"], ["Department", "name"], ["Role", "name"], ["AdminRole", "name"],
  ["Project", "projectCode"], ["Skill", "name"], ["LeaveType", "name"],
];

const tables = async (c) => (await c.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'")).map((r) => r.t);
const count = async (c, t) => Number((await c.query(`SELECT COUNT(*) AS n FROM \`${t}\``))[0].n);
const keys = async (c, t, col) => new Set((await c.query(`SELECT \`${col}\` AS k FROM \`${t}\``)).map((r) => String(r.k)));

const local = await open("LOCAL", process.env.LOCAL_URL ?? "");
const prod = await open("PROD ", process.env.PROD_URL ?? "");
try {
  const lt = new Set(await tables(local));
  const pt = new Set(await tables(prod));
  console.log("\nTable                          local   prod");
  for (const t of [...lt].filter((x) => !x.startsWith("_")).sort()) {
    const l = await count(local, t);
    const p = pt.has(t) ? await count(prod, t) : "missing";
    console.log(`${t.padEnd(30)} ${String(l).padStart(5)} ${String(p).padStart(6)}${p === "missing" ? "  <- table not in prod" : l !== p ? "  *" : ""}`);
  }
  console.log("\nKey differences (names only, no passwords):");
  for (const [t, col] of KEYS) {
    if (!lt.has(t) || !pt.has(t)) continue;
    const lk = await keys(local, t, col);
    const pk = await keys(prod, t, col);
    const onlyLocal = [...lk].filter((k) => !pk.has(k));
    const onlyProd = [...pk].filter((k) => !lk.has(k));
    console.log(`${t}.${col}: ${onlyLocal.length} only in local, ${onlyProd.length} only in prod`);
    if (onlyLocal.length) console.log(`  only local: ${onlyLocal.slice(0, 15).join(", ")}${onlyLocal.length > 15 ? " ..." : ""}`);
    if (onlyProd.length) console.log(`  only prod : ${onlyProd.slice(0, 15).join(", ")}${onlyProd.length > 15 ? " ..." : ""}`);
  }
} catch (error) {
  console.log("FAILED", error.code ?? "", error.message);
} finally {
  await local.end();
  await prod.end();
}
