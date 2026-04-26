import "dotenv/config";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import path from "path";

async function runMigrations() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL env var is required");

  const client = postgres(url, { max: 1 });
  const db = drizzle(client);

  console.log("[migrate] Running migrations...");
  await migrate(db, { migrationsFolder: path.join(__dirname, "../../drizzle") });
  console.log("[migrate] Done");

  await client.end();
}

runMigrations().catch((err) => {
  console.error("[migrate] Failed:", err);
  process.exit(1);
});
