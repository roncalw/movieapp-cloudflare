# September 6 weekend pipeline recovery

Recovery began September 7, 2026, at 7:50 p.m. Eastern (23:50 UTC).
Status: complete. Popularity, Movie List, and cache warming completed without
errors. The manual audit passed all nine exact job records. No import jobs
remain queued or running. Recovery finished September 7 at 9:42:52 p.m. Eastern
(September 8 at 01:42:52 UTC), 17 hours and 17 minutes before the next provider
refresh at 3 p.m. Eastern on September 8.

## Cause and change

The popularity parser required boolean adult/video flags even though this
job only supplies scores for matching movie IDs. A null video flag cancelled
the September 6 import. The parser and both export-reading paths now ignore
classification fields. Valid positive IDs, finite nonnegative scores, source
freshness, and whole-snapshot completeness and coverage checks remain required.
No provider job or schedule was changed.

A fresh read of the September 7 export confirmed movie `1763675` (Attic Panic)
still has `video: null` and a valid popularity score of `0.2141`. Eleven records
in the export have null video flags. All 1,241,166 export records were accepted
by the corrected production importer; no classification-based exclusions remain.

## Deployment and local verification

- Previous deployed Worker version: `f744916f-0a09-471f-af2d-9af58b2c1efe`.
- Popularity correction version: `e1491423-e495-46f9-b0ff-68710c218b76`.
- IMDb query correction version: `a24b90f3-75e4-47f1-be69-de01bb2131ad`.
- TypeScript checking passed.
- All 182 tests across 13 files passed, including five classification variants
  and three tests executing the IMDb batch operations against local D1.
- Deployment preserved existing environment variables.
- Independent full-export verification found 1,241,166 unique IDs, no duplicate
  IDs, and no invalid IDs or popularity values.

## Recovery sources and ordering

The Movie List manual endpoint accepts `runDate=2026-09-06` to select Sunday's
successful dependencies and an explicit `popularityRunId` to select the
replacement snapshot. The recovery waits for each job to complete without
errors before starting its dependent job.

- IMDb: `imdb-ratings-cron-1788656427030-c94a6f17-a1dc-4c34-959c-d3a026c9cbac`.
  Its 1,713,579 staging rows were confirmed present before recovery.
- Replacement popularity:
  `tmdb-popularity-refresh-manual-1788825044371-a7412a24-e0b8-49c6-9b29-0012162a9bf6`.
  Source: September 7 export; all 1,241,166 records staged successfully.
  Validation completed at `2026-09-08 00:28:45` UTC with zero issues and
  99.3748% coverage of the pre-rebuild Movie List.
- Movie List: `movie-list-build-manual-1788827838884-9763464e-a444-4553-bb90-dc0a45edba73`.
  Complete at `2026-09-08 00:51:43` UTC with zero errors. It refreshed 631
  metadata rows, applied the remaining 79,138 IMDb changes, and updated 814,087
  popularity scores. The first attempt had already applied 20,000 IMDb changes.
  The live Movie List contains 820,062 movies.
- Cache warm: `cache-warm-search-manual-1788828727213-6266db21-005d-460a-9787-03a7633ccfbb`.
  Completed at `2026-09-08 01:42:52` UTC. All 3,024 search entries were
  processed across 18 genres, covering 6,136 pages. Every page was a cache hit
  on its verification request; zero errors were recorded.

## Date handling and final audit

The existing weekly-validation endpoint selects runs by their UTC start date.
It cannot validate a recovery that combines Sunday imports with Monday/Tuesday
replacement jobs. Sunday's failed validation remains historical evidence.
The recovery audit must instead verify the exact source and output job IDs,
completion counts, errors, live values, and source relationships. It must not
rewrite timestamps or claim that the historical validation job passed.

## Provider separation

The next provider refresh is Tuesday, September 8, at 3 p.m. America/New_York
(19:00 UTC). Its schedule was preserved. No import jobs were queued or running
before recovery began. The runner checks that no new provider refresh has
started before dispatching Movie List or cache warming, and will not dispatch
another job after 15:00 UTC, four hours before the provider refresh.

Before recovery, live provider relationships numbered 262,492 and the latest
promotion timestamp was `2026-09-04 20:47:39` UTC. Provider staging contained
9,870 change rows; this is a total row count, not a claim that they are unapplied.
Live provider relationships, their latest promotion timestamp, and staging
change-row count were confirmed unchanged after Movie List completion.

## IMDb query failure encountered during recovery

The first Movie List attempt,
`movie-list-build-manual-1788827337977-b2b20ad0-a76d-411c-942b-28af47e9b7c9`,
passed dependency checks but its HTTP request returned 500 with
`D1_ERROR: D1 DB exceeded its CPU time limit and was reset.` It had recorded
631 metadata rows and 20,000 IMDb updates at its last progress checkpoint.
The failed request left a running job record and its lock behind. Recovery
marked only that exact, unchanged record failed and removed only its matching
lock owner; both guarded operations affected one row each. Historical failure
information was retained.

Production EXPLAIN QUERY PLAN showed that both IMDb batch selection and batch
update began by reading the entire selected IMDb run. Selection also needed a
temporary sort before returning 1,000 changed movies. The queries now use
SQLite CROSS JOIN with the existing matching predicates to preserve the
bounded movie/TMDb ID traversal before an exact IMDb lookup. This changes the
execution order, not the source values or which movies qualify for an update.
The new production plans use `(load_run_id, imdb_id)` point lookups and no
temporary sort. No index, provider logic, or schedule change was needed.

Regression tests verify 1,000-row selection, exact source-run use, unchanged
and out-of-range row preservation, safe retries, legacy source time windows,
and the bounded query plans. Retrying the build reuses the completed popularity
snapshot and Sunday's IMDb snapshot; it does not reimport either source.

## Live database verification after Movie List completion

- Zero popularity mismatches among Movie List IDs present in the new export.
- Zero IMDb rating/vote mismatches against the selected Sunday IMDb snapshot.
- IMDb snapshots retained: September 6 (1,713,579 rows) and August 30 (1,710,803).
- Popularity snapshots retained: September 7 (1,241,166 rows) and August 30
  (1,175,628). No other staging snapshots remain in those two tables.
- The valid score `0.2141` for export movie `1763675` was staged successfully.
  That ID is absent from the live Movie List; staging it did not add a movie.
- Default popularity search and IMDb-sorted subscription-provider horror search
  both returned HTTP success with 20 results.
- Cache warming was the only active import job at this verification checkpoint.

## Final recovery audit

The exact-run audit passed all nine records: Sunday's IMDb, TMDb Primary,
New Movie Details; the replacement popularity import; the successful Movie
List retry; its potential-load check, genre promotion, and current-count
snapshot; and cache warming. All selected/processed counts matched, all nine
had completion times and accepted completion emails, and none recorded errors.
Movie List source IDs matched the intended Sunday IMDb and replacement
popularity snapshots. Cache warming began after Movie List completed.

No import jobs remained active at the final check. No unexpired import lock
remained; an unrelated, already-expired May lock was left untouched. The latest
provider refresh was still the successful September 4 run. Both search smoke
tests returned 20 results again after cache warming.

Sunday's failed weekly-validation record and the first failed Movie List
recovery attempt remain in history. The same-day weekly-validation endpoint
was not rerun or relabeled as successful: this audit explicitly covers the
cross-date recovery instead.

Full results, source IDs, retained snapshot counts, live score samples, query
plans, and final job state are saved in
[the verification evidence](2026-09-07-weekend-recovery-evidence.json).
