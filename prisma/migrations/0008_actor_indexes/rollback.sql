-- Rollback for 0008_actor_indexes: removes the four indexes. No data changes; deleting old demos gets slower again.
-- Run only against a throwaway database, or on Supabase with explicit owner approval.

DROP INDEX "audit_log_actor_id_idx";
DROP INDEX "application_event_actor_id_idx";
DROP INDEX "drive_approved_by_idx";
DROP INDEX "job_created_by_idx";
