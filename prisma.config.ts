// Prisma 7 configuration. Connection URLs live here, not in schema.prisma.
// Migrations are applied by scripts/migrate-safe.ts, never by `prisma migrate deploy` (DECISIONS D6).
// The Prisma CLI only ever gets a LOCAL database (PRISMA_DIFF_URL, else TEST_DATABASE_URL), so
// commands like `prisma migrate reset` or `prisma db push` can never reach Supabase.
// The app itself connects through DATABASE_URL at runtime, not through this file.
import { config } from "dotenv";
import { defineConfig } from "prisma/config";
import { isLocalUrl } from "./scripts/lib/db-connection";

config({ path: ".env.local", quiet: true });

const url = process.env.PRISMA_DIFF_URL ?? process.env.TEST_DATABASE_URL ?? "";
if (url && !isLocalUrl(url)) {
  throw new Error("prisma.config.ts only accepts a local database URL (localhost / 127.0.0.1).");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url },
});
