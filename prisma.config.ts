// Prisma 7 configuration. Connection URLs live here, not in schema.prisma.
// Migrations are applied by scripts/migrate-safe.ts, never by `prisma migrate deploy` (DECISIONS D6).
// Prisma uses this URL only for read-only commands such as `prisma migrate diff --from-config-datasource`.
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: ".env.local", quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DIRECT_URL ?? "" },
});
