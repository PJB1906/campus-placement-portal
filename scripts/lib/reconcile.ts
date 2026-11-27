/**
 * Reconciliation checks: records that disagree with each other. Returns one row per problem; an
 * empty list means everything is consistent. Rows carry ids only, never names or emails.
 *
 * - accepted_offer_without_accepted_application / accepted_application_without_accepted_offer:
 *   every accepted offer belongs to an ACCEPTED application, and vice versa.
 * - offer_on_withdrawn_or_rejected_application: no offer on an application the student withdrew
 *   or was rejected from.
 * - offered_application_without_offer: an OFFERED or DECLINED application has its offer (the move to
 *   OFFERED and the offer are written in one transaction, D17). ACCEPTED is covered above.
 * - status_differs_from_latest_event: every application's status equals the to_status of its latest
 *   event (an application with no events fails too). "Latest" is the highest seq (insertion order).
 *
 * - placed_count_differs (PLAN section 4, check 1; PR 6.1): for each college, the student-side
 *   count (student profiles at the college with an accepted offer, the way src/lib/reports.ts counts
 *   placed students) equals the drive-side count (distinct students with an accepted offer on a drive
 *   at that college). It catches a student whose offer was accepted at another college's drive, a
 *   placed student whose profile has moved college or lost it, and the like. It does not run the
 *   report's code: tests/integration/reports.test.ts checks the report's placed count against the
 *   drive-side count.
 *
 * The SQL lives in code (not a .sql file) so the app can bundle it later. A unit test checks that it
 * is one read-only statement, and it is sent in single-statement mode.
 */
import type { Client, QueryConfig } from "pg";

export type ReconciliationProblem = { check_name: string; entity_id: string; detail: string };

export const RECONCILIATION_SQL = `
with latest_event as (
  select distinct on (e.application_id) e.application_id, e.to_status
  from application_event e
  order by e.application_id, e.seq desc
)
select 'accepted_offer_without_accepted_application' as check_name, o.id::text as entity_id,
       format('offer is ACCEPTED but application %s is %s', a.id, a.status) as detail
from offer o
join application a on a.id = o.application_id
where o.status = 'ACCEPTED' and a.status <> 'ACCEPTED'

union all
select 'accepted_application_without_accepted_offer', a.id::text,
       format('application is ACCEPTED but its offer is %s', coalesce(o.status::text, 'missing'))
from application a
left join offer o on o.application_id = a.id
where a.status = 'ACCEPTED' and (o.id is null or o.status <> 'ACCEPTED')

union all
select 'offer_on_withdrawn_or_rejected_application', o.id::text,
       format('offer exists on application %s, which is %s', a.id, a.status)
from offer o
join application a on a.id = o.application_id
where a.status in ('WITHDRAWN', 'REJECTED')

union all
select 'offered_application_without_offer', a.id::text,
       format('application is %s but has no offer', a.status)
from application a
left join offer o on o.application_id = a.id
where a.status in ('OFFERED', 'DECLINED') and o.id is null

union all
select 'status_differs_from_latest_event', a.id::text,
       format('application is %s but its latest event says %s', a.status, coalesce(le.to_status::text, 'nothing (no events)'))
from application a
left join latest_event le on le.application_id = a.id
where le.to_status is distinct from a.status

union all
select 'placed_count_differs', c.id::text,
       format('the report counts %s placed %s but %s %s an accepted offer at this college''s drives',
              r.n, case when r.n = 1 then 'student' else 'students' end,
              d.n, case when d.n = 1 then 'student has' else 'students have' end)
from college c
cross join lateral (
  select count(*)::int as n from profile p
  where p.college_id = c.id and p.role = 'STUDENT'
    and exists (select 1 from application a join offer o on o.application_id = a.id
                where a.student_id = p.id and o.status = 'ACCEPTED')
) r
cross join lateral (
  select count(distinct a.student_id)::int as n
  from offer o join application a on a.id = o.application_id join drive dr on dr.id = a.drive_id
  where o.status = 'ACCEPTED' and dr.college_id = c.id
) d
where r.n <> d.n

order by 1, 2
`;

export async function runReconciliation(client: Client): Promise<ReconciliationProblem[]> {
  // pg supports queryMode at runtime; @types/pg does not declare it yet. Extended mode = one statement only.
  const config = { text: RECONCILIATION_SQL, queryMode: "extended" } as QueryConfig;
  const res = await client.query<ReconciliationProblem>(config);
  return res.rows;
}
