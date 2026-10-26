// One-off cluster-to-cluster copy for the 2026-09-27 TiDB connectivity incident.
// Copies schema + data, table by table, from the old cluster to the new one.
// Run this yourself — it touches your real production data directly.
//
//   SOURCE_DATABASE_URL=mysql://... TARGET_DATABASE_URL=mysql://... node scripts/import/migrate-cluster.mjs
//
// Prints only table names and row counts, never row contents.
import mariadb from "mariadb";

function connOpts(url) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 4000,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ""),
    ssl: { minVersion: "TLSv1.2" },
    connectTimeout: 15000,
    multipleStatements: true,
  };
}

const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.TARGET_DATABASE_URL;
if (!sourceUrl || !targetUrl) {
  console.error("Set SOURCE_DATABASE_URL and TARGET_DATABASE_URL.");
  process.exit(1);
}

const BATCH = 500;

async function main() {
  const src = await mariadb.createConnection(connOpts(sourceUrl));
  const dst = await mariadb.createConnection(connOpts(targetUrl));

  const tables = (await src.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")).map(
    (row) => Object.values(row)[0],
  );
  console.log(`Found ${tables.length} tables in source.`);

  await dst.query("SET FOREIGN_KEY_CHECKS=0");

  for (const table of tables) {
    const t0 = Date.now();
    const [createRow] = await src.query(`SHOW CREATE TABLE \`${table}\``);
    const createSql = createRow["Create Table"];

    await dst.query(`DROP TABLE IF EXISTS \`${table}\``);
    await dst.query(createSql);

    const [{ total }] = await src.query(`SELECT COUNT(*) as total FROM \`${table}\``);
    let copied = 0;

    if (Number(total) > 0) {
      const columns = (await src.query(`SHOW COLUMNS FROM \`${table}\``)).map((c) => c.Field);
      const colList = columns.map((c) => `\`${c}\``).join(", ");
      const placeholders = `(${columns.map(() => "?").join(", ")})`;

      let offset = 0;
      for (;;) {
        const rows = await src.query(`SELECT ${colList} FROM \`${table}\` LIMIT ${BATCH} OFFSET ${offset}`);
        if (rows.length === 0) break;
        const values = rows.map((row) => columns.map((c) => row[c]));
        await dst.batch(`INSERT INTO \`${table}\` (${colList}) VALUES ${placeholders}`, values);
        copied += rows.length;
        offset += BATCH;
        if (rows.length < BATCH) break;
      }
    }

    const status = copied === Number(total) ? "OK" : "MISMATCH";
    console.log(`${table}: ${copied}/${total} rows [${status}] (${Date.now() - t0}ms)`);
  }

  await dst.query("SET FOREIGN_KEY_CHECKS=1");
  await src.end();
  await dst.end();
  console.log("Done.");
}

main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
