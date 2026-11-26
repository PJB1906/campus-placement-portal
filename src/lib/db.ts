/**
 * The app's database client (Prisma with the pg driver). Server code only. Local databases use a
 * plain connection; Supabase uses TLS verified against its root CA, as the scripts do.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { sslFor } from "../../scripts/lib/db-connection";

export function createPrismaClient(url: string): PrismaClient {
  const ssl = sslFor(url);
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url, ...(ssl ? { ssl } : {}) }) });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** One shared client per server process (also across dev hot reloads). */
export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL must be set");
    globalForPrisma.prisma = createPrismaClient(url);
  }
  return globalForPrisma.prisma;
}
