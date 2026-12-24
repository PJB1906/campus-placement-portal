/**
 * Deletes old demos and old usage events for good (D15, D22, D24). Run once a day by /cron/cleanup.
 *
 * A demo goes when its anonymous account is more than 30 days old, or when the account is already gone and only its
 * records are left. Real colleges have no owner, so no delete below can match them. An account that isn't
 * anonymous is never touched. Everything happens in one transaction: if any step fails, nothing is deleted, and
 * the next day's run tries again.
 */
import type { PrismaClient } from "@/generated/prisma/client";

const DAY_MS = 86_400_000;
export const DEMO_DAYS = 30;
export const USAGE_EVENT_DAYS = 60;

export type Deleted = { demos: number; accounts: number; usageEvents: number };

export async function deleteOldDemos(db: PrismaClient, now: Date = new Date()): Promise<Deleted> {
  const demoCutoff = new Date(now.getTime() - DEMO_DAYS * DAY_MS);
  const usageCutoff = new Date(now.getTime() - USAGE_EVENT_DAYS * DAY_MS);

  return db.$transaction(
    async (tx) => {
      // Supabase guards its accounts table with row security. If that ever hid accounts from us, their demos would
      // look abandoned. With this setting the database raises an error instead of hiding rows.
      await tx.$executeRaw`set local row_security = off`;

      // One statement, so it sees one moment in time. An account is always saved before its first record, so a demo
      // that is just being started can't look abandoned.
      const old = await tx.$queryRaw<{ id: string }[]>`
        select id::text as id from auth.users where is_anonymous and created_at < ${demoCutoff}
        union
        select owner::text from (
          select auth_user_id as owner from profile
          union select owner_auth_user_id from company
          union select owner_auth_user_id from college
        ) as records
        where owner is not null and not exists (select 1 from auth.users where users.id = owner)`;
      const ids = old.map((row) => row.id);

      // Records that point at others go first. The database refuses to delete a row that is still pointed at.
      await tx.$executeRaw`
        delete from offer where application_id in (
          select application.id from application
          join drive on drive.id = drive_id join job on job.id = job_id join company on company.id = company_id
          where owner_auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`
        delete from application_event where application_id in (
          select application.id from application
          join drive on drive.id = drive_id join job on job.id = job_id join company on company.id = company_id
          where owner_auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`
        delete from application where drive_id in (
          select drive.id from drive join job on job.id = job_id join company on company.id = company_id
          where owner_auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`
        delete from drive where job_id in (
          select job.id from job join company on company.id = company_id
          where owner_auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`
        delete from job where company_id in (
          select id from company where owner_auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`
        delete from student_detail where profile_id in (
          select id from profile where auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`
        delete from recruiter_detail where profile_id in (
          select id from profile where auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`
        delete from audit_log where actor_id in (
          select id from profile where auth_user_id = any(${ids}::uuid[]))`;
      await tx.$executeRaw`delete from profile where auth_user_id = any(${ids}::uuid[])`;
      await tx.$executeRaw`delete from company where owner_auth_user_id = any(${ids}::uuid[])`;
      await tx.$executeRaw`delete from college where kind = 'DEMO' and owner_auth_user_id = any(${ids}::uuid[])`;

      // Supabase's own tables (sessions and so on) follow the account by themselves.
      const accounts = await tx.$executeRaw`
        delete from auth.users
        where id = any(${ids}::uuid[]) and is_anonymous and created_at < ${demoCutoff}`;
      const usageEvents = await tx.$executeRaw`delete from usage_event where at < ${usageCutoff}`;
      return { demos: ids.length, accounts, usageEvents };
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}
