import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import type { Env } from "../env.js";
import * as schema from "./schema.js";

export function db(env: Env) {
  const sql = neon(env.NEON_DATABASE_URL);
  return drizzle(sql, { schema });
}

export type DB = ReturnType<typeof db>;
