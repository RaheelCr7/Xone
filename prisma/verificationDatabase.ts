/** A disposable verification database must be identified by its URL path, never by another URL component. */
export function assertDisposableDatabaseUrl(databaseUrl: string | undefined): string {
   if (!databaseUrl) throw new Error("DATABASE_URL is required.");
   let url: URL;
   try {
      url = new URL(databaseUrl);
   } catch {
      throw new Error("DATABASE_URL must be a valid database URL.");
   }
   if (!["mysql:", "mariadb:"].includes(url.protocol)) throw new Error("Verification requires a MySQL/MariaDB URL.");
   const databaseName = decodeURIComponent(url.pathname.slice(1));
   if (!/^xone_verify_[A-Za-z0-9_]+$/.test(databaseName)) {
      throw new Error("Database name must start with xone_verify_ and have a nonempty suffix.");
   }
   return databaseName;
}

export function assertResourceSeedPrerequisites(activeUserCount: number, projectCount: number, skillCount: number): void {
   if (activeUserCount < 10) throw new Error("Not enough active users. Run the main seed first.");
   if (projectCount < 10 || skillCount < 35) throw new Error("Resource seed source records are incomplete.");
}
