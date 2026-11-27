-- 0006_usage_event_rules: the database's own rules for usage events (Phase 7, D22). The app already
-- checks the event name (a Zod list) and stores only route patterns and SHA-256 hashes; these checks
-- hold even for a future code path that forgets.
-- Applied by scripts/migrate-safe.ts inside one transaction; do not add BEGIN/COMMIT here.
-- The table has had no writer before this phase, so no existing row can break a check.

ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_event_name_check"
  CHECK ("event_name" IN ('page_view', 'apply', 'drive_approved', 'offer_accepted'));

ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_session_hash_check"
  CHECK ("session_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "usage_event" ADD CONSTRAINT "usage_event_route_check"
  CHECK (char_length("route") <= 100);
