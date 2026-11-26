-- Rollback for 0004_demo_worlds: back to one profile per visitor, required emails and globally
-- unique college names. Fails (and changes nothing) while demo data exists that the old rules
-- forbid: a visitor with two profiles, a profile without an email, or two worlds' colleges with
-- the same name. Removing such data needs a separate, owner-approved step. Run only against a
-- throwaway database, or on Supabase with explicit owner approval.

ALTER TABLE "college" DROP CONSTRAINT "college_owner_matches_kind";

DROP INDEX "college_name_kind_owner_auth_user_id_key";
CREATE UNIQUE INDEX "college_name_kind_key" ON "college"("name", "kind");

DROP INDEX "company_owner_auth_user_id_idx";
DROP INDEX "college_owner_auth_user_id_idx";
ALTER TABLE "company" DROP COLUMN "owner_auth_user_id";
ALTER TABLE "college" DROP COLUMN "owner_auth_user_id";

ALTER TABLE "profile" ALTER COLUMN "email" SET NOT NULL;

DROP INDEX "profile_auth_user_id_role_key";
CREATE UNIQUE INDEX "profile_auth_user_id_key" ON "profile"("auth_user_id");
