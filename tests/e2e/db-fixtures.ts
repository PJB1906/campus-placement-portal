/**
 * Steps of other roles that have no screens yet, done straight in the LOCAL e2e database:
 * the officer's drive approval (Phase 5) and the student's application (Phase 4). They write
 * exactly what those flows will write: the application row together with its APPLIED event.
 * Remove each one when its real flow exists, and drive it through the browser instead.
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

/** Approves the job's only drive and has the student of the same demo world apply to it. */
export async function approveDriveAndApply(jobId: string): Promise<void> {
  const client = new Client({ connectionString: localSupabaseEnv().databaseUrl }); // local only
  await client.connect();
  try {
    await client.query("begin");
    const drive = await client.query<{ id: string; college_id: string }>(
      `update drive set status = 'APPROVED' where job_id = $1 returning id, college_id`,
      [jobId],
    );
    if (drive.rows.length !== 1) throw new Error(`expected one drive for the job, found ${drive.rows.length}`);
    const { id: driveId, college_id: collegeId } = drive.rows[0]!;
    // The student of the world that owns the drive's college: the same visitor (D16).
    const student = await client.query<{ id: string }>(
      `select p.id from profile p join college c on c.id = p.college_id
       where p.role = 'STUDENT' and c.id = $1 and p.auth_user_id = c.owner_auth_user_id`,
      [collegeId],
    );
    if (student.rows.length !== 1) throw new Error("expected one student in the drive's demo world");
    const studentId = student.rows[0]!.id;
    const app = await client.query<{ id: string }>(
      `insert into application (drive_id, student_id) values ($1, $2) returning id`,
      [driveId, studentId],
    );
    await client.query(
      `insert into application_event (application_id, from_status, to_status, actor_id) values ($1, null, 'APPLIED', $2)`,
      [app.rows[0]!.id, studentId],
    );
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    await client.end();
  }
}
