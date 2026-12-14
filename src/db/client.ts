import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
}

declare global {
  var __ll64Pool: Pool | undefined;
}

/** Reuse the pool across dev-server hot reloads. */
const pool = globalThis.__ll64Pool ?? new Pool({ connectionString, max: 10 });
if (process.env.NODE_ENV !== "production") globalThis.__ll64Pool = pool;

export const db = drizzle(pool, { schema });
export { schema };
