-- Rollback for 0004_demo_worlds: back to one profile per visitor, required emails and globally
-- unique college names, without the owner columns.
-- Run it as ONE transaction (`psql --single-transaction`; the migrate-safe dry run does this).
-- The first three statements fail while demo data exists that the old rules forbid (a visitor
-- with several profiles, a profile without an email, the same demo college name in two worlds),
-- so they come first: nothing is removed unless all of them succeed. Removing such data is a
-- separate, owner-approved step. Run only against a throwaway database, or on Supabase with
-- explicit owner approval.

-- 1. Restore the old rules (these are the statements that can fail).
ALTER TABLE "profile" ALTER COLUMN "email" SET NOT NULL;
CREATE UNIQUE INDEX "profile_auth_user_id_key" ON "profile"("auth_user_id");
CREATE UNIQUE INDEX "college_name_kind_key" ON "college"("name", "kind");

-- 2. Remove what 0004 added. This permanently deletes which visitor owns each demo college and
--    company.
DROP INDEX "profile_auth_user_id_role_key";
ALTER TABLE "college" DROP CONSTRAINT "college_owner_matches_kind";
DROP INDEX "college_name_kind_owner_auth_user_id_key";
DROP INDEX "company_owner_auth_user_id_idx";
DROP INDEX "college_owner_auth_user_id_idx";
ALTER TABLE "company" DROP COLUMN "owner_auth_user_id";
ALTER TABLE "college" DROP COLUMN "owner_auth_user_id";
