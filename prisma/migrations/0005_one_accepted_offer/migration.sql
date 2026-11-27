-- 0005_one_accepted_offer: a student can have at most one accepted application, and so at most one
-- accepted offer (D18, D19). The app already checks this under the student's profile lock; this
-- index is the database's own backstop, for any code path that forgets the lock.
-- Written by hand: Prisma's schema can't describe a partial index.
-- Applied by scripts/migrate-safe.ts inside one transaction; do not add BEGIN/COMMIT here.
-- If a student already has two accepted applications, creating the index fails and nothing changes.

CREATE UNIQUE INDEX "application_one_accepted_per_student" ON "application"("student_id") WHERE "status" = 'ACCEPTED';
