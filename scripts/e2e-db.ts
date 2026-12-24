/**
 * Prepares the database the e2e tests use: the LOCAL Supabase stack's Postgres (the same one its
 * auth service uses, as in production). Applies every migration in prisma/migrations through the
 * safe runner's ledger, skipping those already applied, then adds made-up benchmark figures so the
 * Benchmarks page has something to show. Refuses any non-local database.
 *   E2E_DATABASE_URL=<local url> npx tsx scripts/e2e-db.ts   (Playwright sets this)
 */
import { Client } from "pg";
import { describeError, isLocalUrl } from "./lib/db-connection";
import { applyMigration } from "./lib/migrate-safe-core";
import { loadMigrations } from "./lib/migrations";

/**
 * Two made-up institutes and one made-up dataset cohort. None of them exists, so no real college carries an
 * invented number. The ids are fixed, so running this again adds nothing.
 */
async function addMadeUpBenchmarks(client: Client): Promise<void> {
  const institute = "0e2e0000-0000-4000-8000-000000000001";
  const cohort = "0e2e0000-0000-4000-8000-000000000002";
  const unchecked = "0e2e0000-0000-4000-8000-000000000003";
  const source = "https://example.test/nirf/2026.pdf";
  await client.query(
    `insert into college (id, name, city, kind, source_url)
     values ($1, 'Example Institute of Testing', 'Testville', 'BENCHMARK', $3),
            ($2, 'Example dataset (made up)', 'Not stated', 'DATASET_COHORT', $3),
            ($4, 'Example College of Drafts', 'Testville', 'BENCHMARK', $3)
     on conflict do nothing`,
    [institute, cohort, source, unchecked],
  );
  await client.query(
    `insert into benchmark_figure (college_id, programme, year, metric, value, nirf_year, source_url,
                                   source_sha256, page, table_ref, verified_by)
     select $1, 'UG 4-year', '2023-24', f.metric::"BenchmarkMetric", f.value, 2026, $2,
            repeat('0', 64), 3, 'UG 4-year: placement table', 'human'
     from (values ('GRADUATING', 400), ('PLACED', 300), ('MEDIAN_SALARY_INR', 1200000)) as f (metric, value)
     on conflict do nothing`,
    [institute, source],
  );
  // One figure that no person has checked, which the page must say.
  await client.query(
    `insert into benchmark_figure (college_id, programme, year, metric, value, nirf_year, source_url,
                                   source_sha256, page, table_ref, verified_by)
     values ($1, 'PG 2-year', '2023-24', 'PLACED', 90, 2026, $2, repeat('0', 64), 4, 'PG 2-year: placement table',
             'extraction')
     on conflict do nothing`,
    [unchecked, source],
  );
  await client.query(
    `insert into cohort_record (college_id, source_row_no, gender, ssc_percent, ssc_board, hsc_percent, hsc_board,
                                hsc_stream, degree_percent, degree_type, work_experience, etest_percent,
                                specialisation, mba_percent, placed, salary)
     select $1, r.row_no, 'Not stated', 70, 'Example', 70, 'Example', 'Example', 70, 'Example', false, 70,
            'Example', 70, r.salary is not null, r.salary
     from (values (900001, 300000), (900002, null::int)) as r (row_no, salary)
     on conflict do nothing`,
    [cohort],
  );
  console.log("e2e database: made-up benchmark figures ready");
}

async function main(): Promise<void> {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) throw new Error("E2E_DATABASE_URL is not set.");
  if (!isLocalUrl(url)) throw new Error("The e2e database must be local (the local Supabase stack).");

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const all = loadMigrations("prisma/migrations");
    for (const [i, m] of all.entries()) {
      const result = await applyMigration(client, m, all.slice(0, i));
      console.log(`e2e database: ${m.name} ${result.status}`);
    }
    await addMadeUpBenchmarks(client);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(`e2e database setup failed: ${describeError(err)}`);
  process.exit(1);
});
