-- Rollback for 0005_one_accepted_offer: removes the index. The rule then lives in the app only
-- (the profile lock and the placed check). No data changes. Run only against a throwaway database,
-- or on Supabase with explicit owner approval.

DROP INDEX "application_one_accepted_per_student";
