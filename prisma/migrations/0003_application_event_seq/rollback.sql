-- Rollback for 0003_application_event_seq: removes the seq column and its index.
-- Event order then falls back to timestamps only. Run only against a throwaway database.

-- DropIndex
DROP INDEX "application_event_application_id_seq_idx";

-- AlterTable
ALTER TABLE "application_event" DROP COLUMN "seq";


