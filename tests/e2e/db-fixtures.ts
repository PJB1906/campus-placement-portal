/**
 * Steps of other roles that have no screens yet, done straight in the LOCAL e2e database: the
 * officer's drive approval (Phase 5). Remove it when its real flow exists, and drive it through the
 * browser instead.
 */
import { Client } from "pg";
import { localSupabaseEnv } from "./local-supabase";

/** Approves the job's only drive (the officer's step, Phase 5). */
export async function approveDrive(jobId: string): Promise<void> {
  const client = new Client({ connectionString: localSupabaseEnv().databaseUrl }); // local only
  await client.connect();
  try {
    const result = await client.query(`update drive set status = 'APPROVED' where job_id = $1`, [jobId]);
    if (result.rowCount !== 1) throw new Error(`expected one drive for the job, found ${result.rowCount}`);
  } finally {
    await client.end();
  }
}
