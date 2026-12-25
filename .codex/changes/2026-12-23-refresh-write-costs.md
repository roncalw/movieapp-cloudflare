# Weekly movie update costs

Migration 0040 removes four older sort indexes. The Worker explicitly uses the four v2 indexes. Publish the three updated top-movie reports first. Any external report that forces an older index by name needs the same update.

## Evidence

Run `node_modules/.bin/vitest --run test/movieRefreshCosts.spec.ts` to compare D1 row counters and search results. Local D1 measured five writes per popularity change before migration and three after. IMDb rating and vote updates fell from eight writes to five. Each 10,000-row update read 10,000 records. A July 30 export with 815,404 movies and synthetic language, genre and provider assignments returned identical results for three reports and eight sorted pages. This verifies ordering and filtering under those conditions. Production latency remains unmeasured.

October had 4,079,672 popularity changes and 482,067 IMDb updates. Saving two and three writes respectively would avoid 9,605,545 writes, leaving 56.82 million of the original 66.42 million.

## Deployment and recovery

Before applying 0040, record a recovery bookmark, confirm imports and cache warming are idle, verify all four v2 indexes from migration 0031 and check external reports. Compare results and rows read with identical search parameters before and after migration, including second pages. Measure the next successful build against the number of changed records and monitor cache-warming reads. If an index needs restoration, recreate only the affected index from migration 0001 or 0009. Rebuilding consumes writes. Avoid replaying either entire migration.

## Staging experiment

IMDb already stores data by run and IMDb ID without a separate row ID. Validation compares the full file with the staged record count. Staging only changed records would break this protection.

Using the same storage layout for popularity cut 10,000 inserts from 20,000 writes to 10,000. Deletes still cost 10,000. Five weekly files of about 1.25 million records could save another 6.25 million writes. This experiment is excluded from 0040. Before rollout, budget for the initial copy, backfill in bounded ranges, compare all retained rows and run IDs, test interrupted copies and retries, and switch only while imports are idle. Keep the original table until a full build and rollback rehearsal succeed.

## Production rollout on December 24, 2026 UTC

Applied migration 0040 on movieapp-db at 03:55 UTC. The D1 bookmark before the index change was `00000b62-00000000-0000514b-85dcdfebe3f262a5f0bbccefb9e6a97d`. Before copying, the bookmark was `00000b62-000000a6-0000514b-2ec564b4b0382b9d8ed06e020eba02a4`. Before switching tables it was `00000b62-000004ae-0000514b-f8fbb60d1ba27d084ae41d452701d9f5`. These are time-limited recovery references. Restoring a database rewinds unrelated work as well.

The December 20 and November 18 snapshots held 1,289,708 and 1,276,903 records. The copy and both comparison passes completed for all 2,566,611 rows. Wrangler logged internal errors during copying and verification. Both commands exited successfully. Independent D1 checks confirmed the new live table uses WITHOUT ROWID, the original is retained, temporary guards are gone, and no migrations are pending. No queue or Worker configuration was deployed.

Four SQL searches returned identical ordered results and rows read before migration, after 0040 and after the table switch. Each used 40 rows from offset 40, release dates from 2019 onward and at least 500 votes. Popularity and IMDb searches read 134 and 4,999 rows respectively across all languages, and 146 and 8,665 for English. The three updated support reports returned 50, 20 and 50 records. The database measured 5,104,914,432 bytes with the rollback copy. Review retention separately after successful weekend validation. See docs/popularity-storage.md for rollback restrictions. No new full import was run as part of deployment.
