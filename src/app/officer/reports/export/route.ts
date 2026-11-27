/**
 * The officer's placement report as a CSV download (PR 6.1). The role is checked here on the server
 * against the permission table (report.export), as for every action; the proxy also guards /officer.
 */
import { getActor } from "@/lib/auth/actor";
import { can } from "@/lib/auth/permissions";
import { getPrisma } from "@/lib/db";
import { collegeReport, reportCsv } from "@/lib/reports";

const REFUSED = "Your current role can't do that.";

export async function GET(): Promise<Response> {
  const actor = await getActor();
  if (!actor || !can(actor.role, "report.export")) return new Response(REFUSED, { status: 403 });
  const report = await collegeReport(getPrisma(), actor);
  if (!report) return new Response(REFUSED, { status: 403 });
  return new Response(reportCsv(report), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="placement-report.csv"',
      "cache-control": "no-store",
    },
  });
}
