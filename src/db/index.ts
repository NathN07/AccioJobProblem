import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

let sqlClient: ReturnType<typeof postgres> | undefined;

/**
 * Lazily create a small Postgres.js connection pool. Lazy initialization keeps
 * schema imports and static Next.js builds independent of DATABASE_URL.
 */
export function getDb() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is required before accessing the database.");
  }

  sqlClient ??= postgres(connectionString, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });

  return drizzle(sqlClient, { schema });
}
