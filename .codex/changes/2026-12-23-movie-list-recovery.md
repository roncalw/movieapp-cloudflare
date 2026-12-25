# December 20 catalog recovery

## Why the app still worked

MovieApp can keep answering Advanced Search requests from its existing catalog while the weekly build is down. The provider refresh publishes a separate set of viewing options. A successful provider report therefore tells us very little about catalog freshness.

The November 22 and 29 and December 6, 13 and 20 popularity imports completed. Each Movie List build was cancelled while trying to record the start of the potential load check. That check compares the existing catalog with the proposed one before allowing changes. D1 reported too much work within a ten-second window. The error identifies the rejected request, but cannot identify every operation contributing to the overload. On December 20 no movie rows were written by the cancelled build.

## How the build limits database work

1. Read up to 25,000 movie IDs at a time, saving which ranges contain new or changed metadata. A range with no changes needs no metadata update. Count ratings and popularity snapshots using their indexed keys in pages of 50,000. Reject missing or incomplete staging data before publishing.
2. Compare the proposed and current counts using the selected IMDb import and the existing safety thresholds. All genres for one movie stay in one range so distinct movie counts can be summed safely.
3. Apply pending genres. For metadata, write only when a value is different, including changes to or from null. A retry may process thousands of records and write zero. Compare ratings and popularity independently so a movie can get a new rating even if its title and poster did not change.
4. Give D1 time between batches. If an overload interrupts a progress update, wait 15 seconds and read back the checkpoint before retrying. The saved totals are absolute. Incrementing them again could misreport progress. A persistent error stops the job.
5. Hand popularity updates and old snapshot removal to the existing queue. Keep the selected, previously published and active imports. Verify remaining differences and cleanup, then record the current catalog counts before reporting completion.

## How to verify a late recovery

Use the authenticated admin POST endpoints. Never put the bearer token in a URL, log, or release note.

1. Identify the most recent complete set of source imports. Check that no catalog or provider job is active. Use `/admin/import/movie-list/rebuild-manual?runDate=YYYY-MM-DD` with the original UTC pipeline date. For this incident the date was `2026-12-20`. A queued response means work is still running. Follow the exact job ID through the final count snapshot.
2. Confirm that the selected and processed totals agree, both synchronization results report zero remaining differences, and the completion email was accepted. A cache warm started before the build ended cannot verify the new catalog.
3. Use a full all-genre warm after the build. If the independent provider cycle already warmed the same catalog, reuse that completed warm. Otherwise use `/admin/cache/search/warm-manual` without a genre filter. Each full warm can read roughly a billion rows.
4. Submit `/admin/import/weekly-validation-manual?runDate=YYYY-MM-DD&movieListRunId=BUILD_ID&cacheWarmRunId=CACHE_ID`. Check all nine job records, source IDs, counts and notification receipts. Also verify the validation report's own email receipt. Accepted mail means the mail server took responsibility for the message. It does not establish inbox delivery.
5. Keep the original records unchanged. The separate recovery report identifies the replacement build and warm. The scheduled validator continues to evaluate its own pipeline date. Check the next scheduled cycle for completion before its cache window.

## Cost boundaries

No new schedule, external data feed, database table, or search index is required. The expensive parts are changes to indexed values, deletions of old staging data and full cache warms. Compare the next normal weekly run separately from the one-time cleanup of multiple weeks of old imports. The historical baseline is documented in [D1 provider and weekend cost reduction](d1-provider-and-weekend-cost-reduction.md).

## Production results on December 23 UTC

The first manual attempt overlapped a manual provider refresh. During the overlap D1 reported overload and the provider job exhausted its retries after 38,025 movies. The failed provider snapshot was never published. The first catalog attempt passed its load check, updated 3,235 metadata rows and applied 140,000 rating changes. D1 then rejected a progress write. The cancellation email for that attempt has no confirmed delivery receipt.

The next catalog attempt ran separately. It processed all 3,235 metadata candidates with zero repeated writes. It found and applied only the 53,999 remaining IMDb differences and 818,457 popularity differences. It verified zero remaining differences before completing cleanup. The successful attempt ran from 03:47:26 to 04:15:00 UTC. The published catalog grew from 827,388 to 830,280 records.

The independent production audit compared all 830,278 eligible source movies, 414,083 matching IMDb records and 821,904 matching popularity records. All eligible movies were present. The two additional existing catalog entries, TMDB IDs 1655527 and 1745981, no longer have source posters. The incremental build retains them. No manual deletion was performed. There were zero discrepancies in the checked fields. Two live searches each returned 20 movies in the requested order. The popularity test checked the returned IDs against D1 because the public response omits the numeric popularity score.

The replacement provider refresh applied 84 relationship changes. The published data included 89,064 subscription movies, 81,751 ad-supported movies, 108,212 paid movies and 369 theatrical releases. These categories overlap. The national theatrical window was calculated from the start of the refresh, through December 22 Eastern. Of those releases, 270 appeared in the catalog versus 118 before recovery. The remaining 99 comprised 86 absent from the TMDB staging table and 13 without a poster.

All 3,024 cache entries completed. Provider validation passed all four stages. Weekly recovery validation passed all nine jobs, including an accepted retry of the genre notification. Original failed and cancelled records remain available. The next scheduled run has yet to exercise the fix.

## Measured usage

Cloudflare analytics from November 27 at 00:00 UTC through approximately December 23 at 07:16 UTC reported 9.25 billion rows read and 44.92 million rows written. At the start of recovery those figures were 8.13 billion and 23.50 million. The difference of about 1.12 billion reads and 21.42 million writes includes all concurrent traffic and two recovery attempts. It includes removal of 8,682,143 old IMDb and 6,394,264 old popularity records. Database row counters can include index maintenance and are not interchangeable with logical record counts.

This window follows the previous invoice's monthly boundary. Analytics can lag and are not a final bill. At [published D1 prices](https://developers.cloudflare.com/d1/platform/pricing/), 50 million writes and 25 billion reads are included on Workers Paid. The remaining write allowance is about 5.08 million for this window. Do not extrapolate a routine month from the catch-up run. Measure the complete next weekly cycle including its source imports and cache warm before predicting recurring charges.

Deployed Worker version `c4acf975-89ff-40b3-8093-916ec41bdc5b`. The production TypeScript check and all 234 tests passed. The separate test TypeScript configuration still reports two pre-existing fixture errors in `test/personFamily.spec.ts` at lines 106 and 181.

[Exact run records, notification timestamps and comparison results](2026-12-23-movie-list-recovery-evidence.json)
