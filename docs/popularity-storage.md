# Reducing the cost of popularity imports

Each weekly file has about 1.25 million rows. D1 currently stores each movie under an internal row number and maintains a separate index for the run ID and movie ID. The compact table stores the row directly under that pair. Local D1 charged one write per insert instead of two. Deletion still cost one write per record. Every run remains separate, including partial files from failed imports.

This is a one-time, operator-run conversion. The normal migration command for 0040 only removes duplicate movie sort indexes. It does not perform this copy. The Worker continues to use the same table name, columns and conflict key throughout. No new scheduled task or public endpoint is required.

## Before starting

Use one operator and an idle maintenance window. Check that no manual or scheduled imports, cleanup or builds will overlap, that D1 has capacity for both tables, and that the account has headroom for roughly one additional write per retained row plus verification reads. Record a D1 recovery bookmark. Confirm the source still matches migration 0026 and has no custom indexes, triggers, dependent views or foreign keys. A later schema change requires reviewing the copy first. Run the tests from the repository root.

```sh
node_modules/.bin/vitest --run test/popularityStorage.spec.ts test/movieRefreshCosts.spec.ts
node scripts/migratePopularity.mjs status --local
```

Use a disposable local D1 database with the original schema to rehearse. Replace the final argument with `--remote movieapp-db` only when intentionally targeting the configured Cloudflare account. Confirm the printed database ID against the dashboard before any write. The local and remote bindings use different storage.

## Copy and switch

```sh
node scripts/migratePopularity.mjs copy --local
node scripts/migratePopularity.mjs switch --local
node scripts/migratePopularity.mjs status --local
```

The copy commits up to 5,000 rows per request. It resumes after the highest committed run and movie ID. The state stays `copying` until verification and both renames succeed. A second copy reporting zero new rows only means the end was reached. The switch compares all columns, including timestamps, in both directions. Temporary triggers flag any write during verification. The final transaction checks that flag and job status before exchanging names. If it fails, the live table remains in place. After a network error, check status before retrying.

- **original** means the source is live and no copy exists.
- **copying** means the old table is live. Repeat copy after interruptions. A mismatch may mean an earlier page changed. If it persists, stop, inspect the differing runs and rebuild only the disposable compact copy during an idle window. Never discard a retained backup to silence a mismatch.
- **verification-interrupted** means a check has started. Confirm the checking process is gone before running `node scripts/migratePopularity.mjs clear-check --local`. This removes the temporary watchers and verification marker. Start verification again from the beginning.
- **switched** means the compact table is live. The original is retained under `tmdb_movie_popularity_staging_original`.
- **retired** means the compact table is live and the old table has been removed. Normal imports still keep the current and previously applied snapshots. The copy, switch and rollback commands refuse this state. For historical comparisons, restore the archived SQLite file into a separate local database and leave production unchanged.

## Recovery and acceptance

For an immediate rollback, run `node scripts/migratePopularity.mjs rollback --local` in the same environment. It compares both tables again. If new data has arrived, rollback refuses to overwrite it. Keep the current table live and reconcile the changes before attempting any recovery. A database-wide restore can also rewind unrelated data.

After the next scheduled refresh, verify the source count, overlap validation, selected run ID, build, cleanup, cache warm, weekly summary and notifications. Compare D1 writes per staged movie against the pre-conversion baseline. Keep the original table through acceptance. Its storage continues to count against the allowance. Retiring it requires a separate reviewed operation.

## Local evidence and next investigation

A disposable D1 rehearsal with two synthetic 1.25-million-row files copied, verified, switched and rolled back all 2.5 million rows. This measures correctness locally. Production latency and charges remain unverified.

A separate local D1 test with the queue and job indexes measured three writes to record a completed message and two to update progress, for both 25 and 100 movies. Grouping 100 movies per message could avoid about 2.22 million writes over five weekends with October-sized files. To test this safely, keep the existing 25-row SQL inserts in a single atomic batch with one progress record. Check message size, retries, duplicate delivery, final partial batches, completion totals and runtime before changing either queue.
