-- 0008_actor_indexes: an index on each of the four columns that point at a profile and had none (Phase 9, D24).
-- When a profile is deleted, the database looks in these columns for rows that still point at it. Without an
-- index it reads the whole table for every deleted profile, which slows the daily deletion of old demos.
-- Applied by scripts/migrate-safe.ts inside one transaction; do not add BEGIN/COMMIT here.

CREATE INDEX "job_created_by_idx" ON "job"("created_by");
CREATE INDEX "drive_approved_by_idx" ON "drive"("approved_by");
CREATE INDEX "application_event_actor_id_idx" ON "application_event"("actor_id");
CREATE INDEX "audit_log_actor_id_idx" ON "audit_log"("actor_id");
