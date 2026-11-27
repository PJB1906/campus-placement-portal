/**
 * The reconciliation checks: records that disagree with each other (PLAN section 4; D14, D17, D19,
 * D21). One read-only statement returns one row per problem; no rows means everything agrees. Rows
 * carry ids only, never names or emails.
 *
 * Its only parameter, $1, is a world (a visitor's auth user id, D16), or null for the whole
 * database. With a world, only applications to drives at that world's colleges, and only those
 * colleges, are checked. scripts/lib/reconcile.ts runs it over the whole database (tests, seed); the
 * officer's page runs it for the officer's own world (src/lib/reconciliation.ts).
 *
 * - accepted_offer_without_accepted_application / accepted_application_without_accepted_offer:
 *   every accepted offer belongs to an ACCEPTED application, and vice versa.
 * - declined_offer_without_declined_application / declined_application_without_declined_offer: the
 *   same for declined offers (D19). They leave out accepted records, which the accepted checks
 *   already report, so one bad offer is reported once.
 * - offer_on_withdrawn_or_rejected_application: no offer on an application the student withdrew or
 *   was rejected from.
 * - offered_application_without_offer: an OFFERED or DECLINED application has its offer (the move to
 *   OFFERED and the offer are written in one transaction, D17). ACCEPTED is covered above.
 * - status_differs_from_latest_event: every application's status equals the to_status of its latest
 *   event (an application with no events fails too). "Latest" is the highest seq (insertion order).
 * - placed_count_differs (check 1; PR 6.1): for each college, the student-side count (student
 *   profiles at the college with an accepted offer, the way src/lib/reports.ts counts placed
 *   students) equals the drive-side count (distinct students with an accepted offer on a drive at
 *   that college). It catches a student whose offer was accepted at another college's drive, a placed
 *   student whose profile has moved college or lost it, and the like. It does not run the report's
 *   code: tests/integration/reports.test.ts checks the report's placed count against the drive side.
 *
 * A unit test checks that this is one read-only statement whose only parameter is $1.
 */

export type ReconciliationProblem = { check_name: string; entity_id: string; detail: string };

/** What each check means, in plain words, for the officer's page. */
/** What kind of record each check's id points at. */
export const CHECK_RECORD: Record<string, "Offer" | "Application" | "College"> = {
  accepted_offer_without_accepted_application: "Offer",
  accepted_application_without_accepted_offer: "Application",
  declined_offer_without_declined_application: "Offer",
  declined_application_without_declined_offer: "Application",
  offer_on_withdrawn_or_rejected_application: "Offer",
  offered_application_without_offer: "Application",
  status_differs_from_latest_event: "Application",
  placed_count_differs: "College",
};

export const CHECK_TITLES: Record<string, string> = {
  accepted_offer_without_accepted_application: "Every accepted offer belongs to an accepted application",
  accepted_application_without_accepted_offer: "Every accepted application has an accepted offer",
  declined_offer_without_declined_application: "Every declined offer belongs to a declined application",
  declined_application_without_declined_offer: "Every declined application has a declined offer",
  offer_on_withdrawn_or_rejected_application: "No offer on an application that was withdrawn or rejected",
  offered_application_without_offer: "Every offered or declined application has its offer",
  status_differs_from_latest_event: "Every application's status matches its latest recorded change",
  placed_count_differs: "Placed students counted by college match the students with an accepted offer",
};

export const RECONCILIATION_SQL = `
with scoped_college as (
  select c.id from college c
  where $1::uuid is null or c.owner_auth_user_id = $1::uuid
),
scoped_application as (
  select a.id, a.status, a.student_id
  from application a
  join drive d on d.id = a.drive_id
  where d.college_id in (select id from scoped_college)
),
latest_event as (
  select distinct on (e.application_id) e.application_id, e.to_status
  from application_event e
  where e.application_id in (select id from scoped_application)
  order by e.application_id, e.seq desc
)
select 'accepted_offer_without_accepted_application' as check_name, o.id::text as entity_id,
       format('offer is ACCEPTED but application %s is %s', a.id, a.status) as detail
from offer o
join scoped_application a on a.id = o.application_id
where o.status = 'ACCEPTED' and a.status <> 'ACCEPTED'

union all
select 'accepted_application_without_accepted_offer', a.id::text,
       format('application is ACCEPTED but its offer is %s', coalesce(o.status::text, 'missing'))
from scoped_application a
left join offer o on o.application_id = a.id
where a.status = 'ACCEPTED' and (o.id is null or o.status <> 'ACCEPTED')

union all
select 'declined_offer_without_declined_application', o.id::text,
       format('offer is DECLINED but application %s is %s', a.id, a.status)
from offer o
join scoped_application a on a.id = o.application_id
where o.status = 'DECLINED' and a.status not in ('DECLINED', 'ACCEPTED')

union all
select 'declined_application_without_declined_offer', a.id::text,
       format('application is DECLINED but its offer is %s', o.status)
from scoped_application a
join offer o on o.application_id = a.id
where a.status = 'DECLINED' and o.status not in ('DECLINED', 'ACCEPTED')

union all
select 'offer_on_withdrawn_or_rejected_application', o.id::text,
       format('offer exists on application %s, which is %s', a.id, a.status)
from offer o
join scoped_application a on a.id = o.application_id
where a.status in ('WITHDRAWN', 'REJECTED')

union all
select 'offered_application_without_offer', a.id::text,
       format('application is %s but has no offer', a.status)
from scoped_application a
left join offer o on o.application_id = a.id
where a.status in ('OFFERED', 'DECLINED') and o.id is null

union all
select 'status_differs_from_latest_event', a.id::text,
       format('application is %s but its latest event says %s', a.status, coalesce(le.to_status::text, 'nothing (no events)'))
from scoped_application a
left join latest_event le on le.application_id = a.id
where le.to_status is distinct from a.status

union all
select 'placed_count_differs', c.id::text,
       format('the report counts %s placed %s but %s %s an accepted offer at this college''s drives',
              r.n, case when r.n = 1 then 'student' else 'students' end,
              d.n, case when d.n = 1 then 'student has' else 'students have' end)
from scoped_college c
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
