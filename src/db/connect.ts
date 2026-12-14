import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Database handle for scripts and jobs. Separate from client.ts because that
 * one is marked server-only for the Next runtime; this one runs under plain bun.
 */
export function connect(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  }
  const pool = new Pool({ connectionString, max: 4 });
  return { db: drizzle(pool, { schema }), pool, schema };
}
