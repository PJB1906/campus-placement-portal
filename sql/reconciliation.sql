-- Reconciliation checks: records that disagree with each other. Returns one row per problem;
-- no rows means everything is consistent. Rows carry ids only, never names or emails.
--
-- 1. placed_count_mismatch: per college, students with an accepted offer must equal students with
--    an ACCEPTED application ("placed" in reports is derived from accepted offers).
-- 2. accepted_offer_without_accepted_application / accepted_application_without_accepted_offer:
--    every accepted offer belongs to an ACCEPTED application, and vice versa.
-- 3. offer_on_withdrawn_or_rejected_application: no offer on an application the student withdrew
--    or was rejected from.
-- 4. status_differs_from_latest_event: every application's status equals the to_status of its latest
--    event (an application with no events fails too). Ties on the event time are broken by id, so
--    each status change should be its own transaction.

with placed_by_offer as (
  -- college_key: the college id as text, '' for students without a college (so the full join can match them).
  select coalesce(p.college_id::text, '') as college_key, count(distinct a.student_id) as n
  from offer o
  join application a on a.id = o.application_id
  join profile p on p.id = a.student_id
  where o.status = 'ACCEPTED'
  group by 1
),
placed_by_application as (
  select coalesce(p.college_id::text, '') as college_key, count(distinct a.student_id) as n
  from application a
  join profile p on p.id = a.student_id
  where a.status = 'ACCEPTED'
  group by 1
),
latest_event as (
  select distinct on (e.application_id) e.application_id, e.to_status
  from application_event e
  order by e.application_id, e.at desc, e.id desc
)
select 'placed_count_mismatch' as check_name,
       coalesce(nullif(coalesce(o.college_key, a.college_key), ''), 'no college') as entity_id,
       format('accepted offers: %s students; accepted applications: %s students', coalesce(o.n, 0), coalesce(a.n, 0)) as detail
from placed_by_offer o
full join placed_by_application a on a.college_key = o.college_key
where coalesce(o.n, 0) <> coalesce(a.n, 0)

union all
select 'accepted_offer_without_accepted_application', o.id::text,
       format('offer is ACCEPTED but application %s is %s', a.id, a.status)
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
select 'status_differs_from_latest_event', a.id::text,
       format('application is %s but its latest event says %s', a.status, coalesce(le.to_status::text, 'nothing (no events)'))
from application a
left join latest_event le on le.application_id = a.id
where le.to_status is distinct from a.status

order by 1, 2
