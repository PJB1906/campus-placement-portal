-- Rollback for 0006_usage_event_rules: removes the three checks. The rules then live in the app only
-- (src/lib/usage.ts). No data changes. Run only against a throwaway database, or on Supabase with
-- explicit owner approval.

ALTER TABLE "usage_event" DROP CONSTRAINT "usage_event_route_check";
ALTER TABLE "usage_event" DROP CONSTRAINT "usage_event_session_hash_check";
ALTER TABLE "usage_event" DROP CONSTRAINT "usage_event_event_name_check";
