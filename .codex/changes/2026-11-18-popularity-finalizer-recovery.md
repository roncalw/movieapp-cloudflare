# November 15 pipeline failure and recovery

Status: complete. Popularity, Movie List, snapshot cleanup, and the full search
cache warm are recovered. The exact-run audit passed all nine records. Recovery
finished at `2026-11-18 06:40:20` UTC (1:40 a.m. America/New_York), with no active
import jobs or unexpired import locks remaining.

## What happened, in plain language

The November 15 job successfully copied every popularity record into staging,
but failed while checking the delivery and recording its approval. Think of a
warehouse that received every box but could not finish its inspection paperwork.
Movie List correctly waited for that approval instead of using an unvalidated
snapshot. Search cache warming then waited for Movie List.

The database rejected work because too many resources were consumed within a
ten-second window. The finalizer performed redundant large scans, and its queue
retried errors immediately. Nine exceptions occurred within roughly 2.3 seconds;
the attempts exhausted their retry allowance while the database was still busy.
Normal waiting for unfinished imports also consumed that same retry allowance.

This weakness can exist for weeks before it becomes visible. Database work
varies with data volume, query plans, cache state, and other activity. November 1
completed; November 8 and 15 ended with failed popularity finalizers. The export
grew from 1,267,222 records on November 1 to 1,275,504 on November 15, but that small
increase alone does not establish the trigger. November 15 logs prove overload
and rapid retries. The precise combination that first crossed the resource limit,
and November 8's underlying database exception, were not independently established.

## Evidence for the original failure

- Run: `tmdb-popularity-refresh-cron-1794726017959-d086de8d-645e-419d-b3e5-15b112824b3a`.
- All 1,275,504 source records were present in staging and accounted for by the
  completed-message ledger. Only the finalizer remained unfinished.
- Cloudflare logged nine queue exceptions from `07:20:11.975` through
  `07:20:14.304` UTC on November 15.
- Error: `D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.`
- The stack reached `recordImportJobQueueMessageCompletion` from
  `finalizeTmdbPopularityRun`, identifying the failing completion operation.
- The deployed popularity queue had `retry_delay: 0` and ten delivery retries.

## What changed and why

| Area | Before | After |
| --- | --- | --- |
| Popularity approval | Separate staging and overlap scans ran alongside other reads. | One indexed pass counts both; remaining reads run sequentially. Exact row counts, minimum size, coverage, and previous-snapshot checks remain required. |
| Waiting for imports | Normal waiting spent delivery retries. | A fresh check runs after five minutes; waiting is bounded to 24 deferred checks and does not spend error retries. |
| Queue error recovery | Popularity and Movie List errors could retry immediately. | Both queues wait 60 seconds between errors. Movie List runs one heavy batch at a time to reduce competing database work. |
| Movie List safety counts | Several queries repeatedly scanned the same movie, genre, and provider tables. | Counts sharing a table share a scan; separate reads have bounded overload retries. All eligibility rules and safety thresholds remain unchanged. |
| Rating and popularity comparisons | A count or a search for the next 1,000 changes could scan a whole snapshot. | Comparisons inspect at most 25,000 movie IDs per read, with indexed source lookups. The next-batch search continues across empty ranges. |
| IMDb write recovery | A temporary write error cancelled the rebuild. | After overload, the code waits, rereads remaining differences, and updates only unfinished rows. It recognizes writes committed before an error response and counts them once. Attempts remain bounded. |
| IMDb staging cleanup | Optional-bound `OR` predicates prevented index range seeking. | Absent bounds are omitted from SQL. SQLite seeks by both `load_run_id` and `imdb_id`, preserving open-ended boundary ranges and retained/active snapshots. |
| Failure records | Overload could also prevent recording failure, leaving a stranded running record. | Error handlers wait for the resource window to recover. Rebuild failures include phase and stack details for diagnosis. This cannot guarantee persistence through a prolonged database outage. |

The reduced popularity validation returned the same staging and coverage counts
while eliminating a separate scan of 1,275,504 records. The combined Movie List
readiness query took 433.6 ms in a production check. Genre, provider, and current
movie counts took approximately 613, 217, and 679 ms respectively; the potential
movie count took 6,001 ms. These are individual observations, not timing guarantees.

Production `EXPLAIN QUERY PLAN` confirmed the cleanup defect and correction:

- Before: `PRIMARY KEY (load_run_id=?)`.
- After: `PRIMARY KEY (load_run_id=? AND imdb_id>? AND imdb_id<?)`.

When the correction went live, 717 of 1,000 IMDb cleanup messages had completed.
All 1,000 were complete by `2026-11-18 05:49:29` UTC. Existing queued messages
continued under the corrected code; the recovery did not need another restart.

## Recovery results

The recovery follows the September procedure: use exact successful source IDs,
finish popularity before rebuilding Movie List, then warm the full search cache.
A date-only weekly validator cannot describe this cross-date recovery. The audit
uses exact run IDs instead; historical failed jobs are not relabeled successful.

| Stage | Result |
| --- | --- |
| Replacement popularity | Complete at `2026-11-18 05:03:41` UTC. All 1,276,903 November 17 export records validated; 99.1032% pre-rebuild Movie List coverage; zero issues or terminal errors. |
| Movie List | Complete at `2026-11-18 05:52:11` UTC. The successful run accounted for all 893,952 planned updates, with zero terminal errors. Live Movie List contains 827,388 movies. |
| Independent live-value audit | Zero IMDb rating/vote mismatches and zero popularity mismatches against the selected snapshots, across all movie-ID ranges. |
| Retention | Only the selected and previously applied IMDb and popularity snapshots remain. Cleanup removed 3,454,846 obsolete IMDb rows and 3,811,416 obsolete popularity rows. |
| Provider preservation | All 275,315 live relationships, latest promotion timestamp `2026-11-17 21:22:19` UTC, and 2,717 provider change staging rows match the baseline. |
| Search smoke tests | Default popularity search and IMDb-sorted subscription-provider horror search each returned 20 results successfully. |
| Cache warm | Complete at `2026-11-18 06:40:20` UTC. All 3,024 combinations across 18 genres finished with zero errors. All 6,377 pages returned cache hits on their verification requests. |

Recovery exposed additional large-query problems after the popularity fix. Earlier
Movie List attempts stopped at readiness, safety counts, IMDb batch selection,
or an IMDb write. Two stranded records required guarded repair after their HTTP
requests had ended: the first rebuild and one child safety check. Only the exact
unchanged records were marked failed, and only the first rebuild's matching lock
was removed. Each guarded operation affected one row. Later attempts recorded
their own cancellation and released their locks normally.

Successful partial writes were retained. Earlier attempts applied 11,000 and
44,503 IMDb changes; the successful attempt applied the remaining 73,970. The
independent final comparison, rather than these progress totals alone, establishes
that all matching live values agree with the source. Transient queue overloads
occurred during the successful run and recovered through delayed delivery retries.

## Exact source and output records

- Sunday IMDb: `imdb-ratings-cron-1794704417615-d37a6762-84ff-491e-b1a3-a312f30a721d`.
- Sunday TMDb Primary: `tmdb-primary-cron-1794711617707-a16781a5-b416-476f-908a-80f6199de16c`.
- Sunday new-movie details: `tmdb-new-movie-details-cron-1794718817490-66148116-b5b0-4d75-ac82-d5b61b1a137c`.
- Replacement popularity: `tmdb-popularity-refresh-manual-1794976083420-077c3057-91bf-424a-8214-2e4c4fa406ee`.
- Successful Movie List: `movie-list-build-manual-1794979386070-6fdfd7d9-fe5b-41ed-8808-726ded6700a6`.
- Cache warm: `cache-warm-search-manual-1794981309545-8edd42dc-0430-46aa-8f77-8f7ced885826`.

The successful rebuild explicitly selected Sunday's IMDb and the replacement
popularity run while using `runDate=2026-11-15` for the other dependencies. Its
child safety check, genre promotion, and current-count snapshot are included in
the evidence. The November 8 and 15 failed popularity records remain unchanged.

## Verification and limits

All 208 tests across 19 files passed, including actual local-D1 index-plan tests,
range boundaries, exact snapshot selection, retained/active snapshot protection,
retry limits, and ambiguous write-result reconciliation. Production TypeScript
checking and whitespace validation passed. The separate test TypeScript config
still reports pre-existing fixture typing errors in unchanged
`test/personFamily.spec.ts` at lines 106 and 181.

Deployed Worker version: `8164f52a-1ee6-44a6-aee9-756c9fee0602`.

No schedules, provider jobs, or safety thresholds were changed.
No commit was created. The old, expired May `movie-search-build` lock was left
untouched. At the final post-cache check there were no active import jobs or unexpired
import locks. Both search smoke tests again returned 20 results, provider counts
and promotion time remained unchanged, and all nine audited jobs had accepted
completion notifications. The final exact-run audit recorded zero issues.

Full run records, live-value checks, retained snapshot counts, query plans,
queue settings, and intermediate recovery attempts are saved in
[the recovery evidence](2026-11-18-popularity-recovery-evidence.json).
