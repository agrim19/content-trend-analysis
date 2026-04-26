import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL env var is required");

const queryClient = postgres(DATABASE_URL, { max: 10 });

export const db = drizzle(queryClient, { schema });

export type DB = typeof db;
