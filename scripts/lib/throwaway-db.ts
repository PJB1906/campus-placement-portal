/**
 * Creates a temporary, empty database on a LOCAL Postgres server (Docker or the CI service)
 * and drops it afterwards. Refuses any non-local server, so it can never touch Supabase.
 */
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { isLocalUrl } from "./db-connection";

export type ThrowawayDatabase = {
  name: string;
  url: string;
  client: Client;
  drop: () => Promise<void>;
};

export async function createThrowawayDatabase(serverUrl: string): Promise<ThrowawayDatabase> {
  if (!isLocalUrl(serverUrl)) {
    throw new Error("Throwaway databases are only created on a local server (localhost / 127.0.0.1).");
  }
  const name = `msafe_${Date.now()}_${randomBytes(3).toString("hex")}`;
  await withAdmin(serverUrl, (admin) => admin.query(`create database "${name}"`));

  const parsed = new URL(serverUrl);
  parsed.pathname = `/${name}`;
  const url = parsed.toString();
  const client = new Client({ connectionString: url });
  await client.connect();

  let dropped = false;
  return {
    name,
    url,
    client,
    drop: async () => {
      if (dropped) return;
      dropped = true;
      await client.end().catch(() => {});
      await withAdmin(serverUrl, (admin) => admin.query(`drop database if exists "${name}" with (force)`));
    },
  };
}

async function withAdmin(serverUrl: string, fn: (admin: Client) => Promise<unknown>): Promise<void> {
  const admin = new Client({ connectionString: serverUrl });
  await admin.connect();
  try {
    await fn(admin);
  } finally {
    await admin.end();
  }
}
