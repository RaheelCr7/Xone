// Replaces ALL data in the target database with the data from the source database (same schema on both).
// Default is a DRY RUN: it only prints row counts. Nothing is written unless both confirmations are set.
//
//   LOCAL_URL="mysql://..."  PROD_URL="mysql://..."  node scripts/import/copy-local-to-prod.mjs            (dry run)
//   ... BACKUP_DONE=yes CONFIRM_REPLACE=yes-replace-production node scripts/import/copy-local-to-prod.mjs   (real copy)
//
// The `_prisma_migrations` table is never touched. Take a TiDB Cloud backup before the real copy.
import mariadb from "mariadb";

const SKIP = new Set(["_prisma_migrations"]);
const MAX_ROWS = 100;
const MAX_BYTES = 1_500_000;

function parse(label, raw) {
  if (!raw) throw new Error(`${label} is not set.`);
  const url = new URL(raw);
  const hosted = !["localhost", "127.0.0.1"].includes(url.hostname);
  return {
    label,
    hosted,
    name: `${url.hostname}/${url.pathname.slice(1)}`,
    options: {
      host: url.hostname,
      port: Number(url.port || (hosted ? 4000 : 3306)),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.slice(1),
      ...(hosted ? { ssl: { minVersion: "TLSv1.2" } } : {}),
      connectTimeout: 30000,
      dateStrings: true,
      jsonStrings: true,
      multipleStatements: false,
    },
  };
}

const src = parse("LOCAL_URL", process.env.LOCAL_URL);
const dst = parse("PROD_URL", process.env.PROD_URL);
const allowLocalTarget = process.env.ALLOW_LOCAL_TARGET === "1";
if (src.hosted) throw new Error("Refusing: LOCAL_URL must be a localhost database.");
if (!dst.hosted && !allowLocalTarget) throw new Error("Refusing: PROD_URL must be the hosted database.");
if (src.name === dst.name) throw new Error("Refusing: source and target are the same database.");

const real = process.env.BACKUP_DONE === "yes" && process.env.CONFIRM_REPLACE === "yes-replace-production";
console.log(`Source: ${src.name}\nTarget: ${dst.name}\nMode  : ${real ? "REAL COPY (target data will be replaced)" : "dry run (nothing is written)"}\n`);

const local = await mariadb.createConnection(src.options);
const prod = await mariadb.createConnection(dst.options);

const q = (c, sql, params) => c.query(sql, params);
const count = async (c, t) => Number((await q(c, `SELECT COUNT(*) AS n FROM \`${t}\``))[0].n);

async function columns(c, t) {
  const rows = await q(c, "SELECT column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? ORDER BY ordinal_position", [t]);
  return rows.map((r) => r.c);
}

function sizeOf(v) {
  if (v === null || v === undefined) return 1;
  if (Buffer.isBuffer(v)) return v.length;
  if (typeof v === "string") return v.length;
  return 8;
}

try {
  const tables = (await q(local, "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name")).map((r) => r.t).filter((t) => !SKIP.has(t));
  const prodTables = new Set((await q(prod, "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'")).map((r) => r.t));

  const problems = [];
  const plan = [];
  console.log("Table".padEnd(34), "source".padStart(7), "target".padStart(7));
  for (const t of tables) {
    if (!prodTables.has(t)) { problems.push(`Table ${t} does not exist in the target. Run the migrations on the target first.`); continue; }
    const [lc, pc] = [await columns(local, t), await columns(prod, t)];
    if (lc.join() !== pc.join()) problems.push(`Table ${t} has different columns (source: ${lc.join(",")} | target: ${pc.join(",")}).`);
    const [ln, pn] = [await count(local, t), await count(prod, t)];
    console.log(t.padEnd(34), String(ln).padStart(7), String(pn).padStart(7));
    plan.push({ t, cols: lc, ln });
  }
  if (problems.length) {
    console.log("\nCannot continue:");
    for (const p of problems) console.log(`  - ${p}`);
    process.exitCode = 1;
  } else if (!real) {
    console.log("\nDry run only. To copy for real: take a TiDB backup, then re-run with BACKUP_DONE=yes CONFIRM_REPLACE=yes-replace-production.");
  } else {
    await q(prod, "SET SESSION foreign_key_checks = 0");
    const fk = (await q(prod, "SELECT @@foreign_key_checks AS f"))[0].f;
    if (Number(fk) !== 0) throw new Error("Could not turn off foreign key checks on the target. Nothing was changed.");

    for (const { t, cols, ln } of plan) {
      await q(prod, `TRUNCATE TABLE \`${t}\``);
      if (ln === 0) continue;
      const colList = cols.map((c) => `\`${c}\``).join(",");
      const rows = await local.query({ sql: `SELECT ${colList} FROM \`${t}\``, rowsAsArray: true });
      let batch = [];
      let bytes = 0;
      const flush = async () => {
        if (!batch.length) return;
        const placeholders = batch.map(() => `(${cols.map(() => "?").join(",")})`).join(",");
        await prod.query(`INSERT INTO \`${t}\` (${colList}) VALUES ${placeholders}`, batch.flat());
        batch = [];
        bytes = 0;
      };
      for (const row of rows) {
        batch.push(row);
        bytes += row.reduce((s, v) => s + sizeOf(v), 0);
        if (batch.length >= MAX_ROWS || bytes >= MAX_BYTES) await flush();
      }
      await flush();
      const pk = (await q(prod, "SELECT column_name AS c, extra AS e FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND extra LIKE '%auto_increment%'", [t]))[0];
      if (pk) {
        const max = Number((await q(prod, `SELECT COALESCE(MAX(\`${pk.c}\`), 0) AS m FROM \`${t}\``))[0].m);
        try { await q(prod, `ALTER TABLE \`${t}\` AUTO_INCREMENT = ${max + 1}`); } catch { /* the allocator follows explicit ids */ }
      }
      console.log(`  copied ${t}: ${ln} rows`);
    }

    await q(prod, "SET SESSION foreign_key_checks = 1");
    console.log("\nVerifying row counts...");
    let bad = 0;
    for (const { t, ln } of plan) {
      const pn = await count(prod, t);
      if (pn !== ln) { bad++; console.log(`  MISMATCH ${t}: source ${ln}, target ${pn}`); }
    }
    console.log(bad === 0 ? "All tables match. Copy complete." : `${bad} table(s) do not match. Restore the backup and tell me what you see.`);
  }
} catch (error) {
  console.log("FAILED", error.code ?? "", error.message);
  process.exitCode = 1;
} finally {
  await local.end();
  await prod.end();
}
