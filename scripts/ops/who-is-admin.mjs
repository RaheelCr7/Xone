// Read-only: lists who can administer this database (Super Admins and users with an admin role). No passwords.
import mariadb from "mariadb";

const url = new URL(process.env.DATABASE_URL ?? "");
const conn = await mariadb.createConnection({
  host: url.hostname, port: Number(url.port || 4000),
  user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
  database: url.pathname.slice(1), ssl: { minVersion: "TLSv1.2" }, connectTimeout: 20000,
});
try {
  const rows = await conn.query(
    "SELECT u.username, u.fullName, u.isSuperAdmin AS sa, u.isActive AS act, a.name AS adminRole FROM `User` u LEFT JOIN `AdminRole` a ON a.id = u.adminRoleId WHERE u.isSuperAdmin = 1 OR u.adminRoleId IS NOT NULL ORDER BY u.isSuperAdmin DESC, u.username",
  );
  console.log(`database: ${url.pathname.slice(1)} | users with admin power: ${rows.length}`);
  for (const r of rows) console.log(`  ${String(r.username).padEnd(22)} superAdmin=${Number(r.sa) === 1 ? "YES" : "no "} active=${Number(r.act) === 1 ? "yes" : "NO"} adminRole=${r.adminRole ?? "-"}  (${r.fullName})`);
  const total = await conn.query("SELECT COUNT(*) AS n FROM `User`");
  console.log(`total users: ${Number(total[0].n)}`);
} catch (error) {
  console.log("FAILED", error.code ?? "", error.message);
} finally {
  await conn.end();
}
