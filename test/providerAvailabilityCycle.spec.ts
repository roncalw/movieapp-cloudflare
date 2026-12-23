import { sendSmtpEmail } from "../src/notifications/smtpClient";
vi.mock("../src/notifications/smtpClient", () => ({ sendSmtpEmail: vi.fn() }));
import { processTmdbProviderRefreshDiscoveryMessage } from "../src/imports/tmdbProviderRefresh";
import { getMovieCardDataByTmdbId, getMovieCardDataByTmdbIds } from "../src/httpRouting/movieSearch";
import { env as testEnv } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	continueIndependentProviderAvailabilityCycle,
	finalizeProviderAvailabilityCycleForCacheRun,
} from "../src/jobs/providerAvailabilityCycle";
import type { Env } from "../src/shared/types";

const PROVIDER_REFRESH_JOB_RUN_ID = "tmdb-provider-refresh-cron-test-cycle";

async function resetProviderCycleTables() {
	/*
		This test uses the local, isolated D1 database supplied by the Cloudflare
		test runner. Only the columns exercised by the provider cycle are required.
		Using real SQLite statements here verifies the changed-relationship apply,
		the exact job-run links, and the JSON-backed cache source together.
	*/
	await testEnv.DB.batch([
		testEnv.DB.prepare("DROP TABLE IF EXISTS us_theater_movies"),
		testEnv.DB.prepare("DROP TABLE IF EXISTS us_theater_refresh"),
		testEnv.DB.prepare("CREATE TABLE us_theater_movies(tmdb_id INTEGER PRIMARY KEY)"),
		testEnv.DB.prepare("CREATE TABLE us_theater_refresh(id INTEGER PRIMARY KEY, through_date TEXT, movie_count INTEGER)"),
		testEnv.DB.prepare("DROP TABLE IF EXISTS us_paid_movies"),
		testEnv.DB.prepare("DROP TABLE IF EXISTS us_paid_snapshot"),
		testEnv.DB.prepare("CREATE TABLE us_paid_movies(load_run_id TEXT, tmdb_id INTEGER, PRIMARY KEY(load_run_id,tmdb_id)) WITHOUT ROWID"),
		testEnv.DB.prepare("CREATE TABLE us_paid_snapshot(id INTEGER PRIMARY KEY, load_run_id TEXT, movie_count INTEGER)"),
		testEnv.DB.prepare("DROP TABLE IF EXISTS import_job_locks"),
		testEnv.DB.prepare("DROP TABLE IF EXISTS import_job_runs"),
		testEnv.DB.prepare(
			"DROP TABLE IF EXISTS movie_watch_provider_changes_staging",
		),
		testEnv.DB.prepare("DROP TABLE IF EXISTS tmdb_us_flatrate_movies_staging"),
		testEnv.DB.prepare("DROP TABLE IF EXISTS tmdb_us_ads_refresh_candidates"),
		testEnv.DB.prepare("DROP TABLE IF EXISTS movie_watch_providers"),
		testEnv.DB.prepare(`CREATE TABLE import_job_locks (
			job_name TEXT PRIMARY KEY,
			locked_at TEXT NOT NULL,
			lock_expires_at TEXT NOT NULL,
			owner TEXT NOT NULL
		)`),
		testEnv.DB.prepare(`CREATE TABLE import_job_runs (
			job_run_id TEXT PRIMARY KEY,
			job_name TEXT NOT NULL,
			status TEXT NOT NULL,
			trigger TEXT NOT NULL,
			selected_count INTEGER NOT NULL DEFAULT 0,
			queued_count INTEGER NOT NULL DEFAULT 0,
			processed_count INTEGER NOT NULL DEFAULT 0,
			updated_count INTEGER NOT NULL DEFAULT 0,
			error_count INTEGER NOT NULL DEFAULT 0,
			provider_rows_inserted INTEGER NOT NULL DEFAULT 0,
			started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			last_progress_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			ended_at TEXT,
			last_error TEXT,
			result_json TEXT,
			notification_sent_at TEXT,
			notification_error TEXT
		)`),
		testEnv.DB.prepare(`CREATE INDEX idx_import_job_runs_job_status
			ON import_job_runs (job_name, status, started_at)`),
		testEnv.DB.prepare(`CREATE TABLE tmdb_us_flatrate_movies_staging (
			tmdb_id INTEGER PRIMARY KEY,
			load_run_id TEXT NOT NULL,
			discovered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		)`),
		testEnv.DB.prepare(`CREATE TABLE tmdb_us_ads_refresh_candidates (
			tmdb_id INTEGER PRIMARY KEY,
			load_run_id TEXT NOT NULL,
			discovered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		)`),
		testEnv.DB.prepare(`CREATE TABLE movie_watch_provider_changes_staging (
			load_run_id TEXT NOT NULL,
			tmdb_id INTEGER NOT NULL,
			provider_id INTEGER NOT NULL,
			region TEXT NOT NULL,
			staged_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			change_type TEXT NOT NULL,
			applied_at TEXT,
			PRIMARY KEY (load_run_id, tmdb_id, provider_id, region)
		)`),
		testEnv.DB.prepare(`CREATE TABLE movie_watch_providers (
			tmdb_id INTEGER NOT NULL,
			provider_id INTEGER NOT NULL,
			region TEXT NOT NULL,
			promotion_run_id TEXT,
			promoted_at TEXT,
			PRIMARY KEY (tmdb_id, provider_id, region)
		)`),
	]);
}

describe("independent provider availability cycle", () => {
	beforeEach(async () => {
		await resetProviderCycleTables();
	});

	it("discovers paid movies after ads and rejects a partial list without changing live offers", async () => {
		const send = vi.fn().mockResolvedValue(undefined);
		const env = { DB: testEnv.DB, TMDB_API_KEY: "test-key", TMDB_ENRICHMENT_QUEUE: {send} } as unknown as Env;
		await testEnv.DB.batch([
			testEnv.DB.prepare("INSERT INTO us_paid_snapshot VALUES (1,'live',100000)"),
			testEnv.DB.prepare("INSERT INTO import_job_runs(job_run_id,job_name,status,trigger) VALUES (?, 'tmdb-provider-refresh','running','cron')").bind(PROVIDER_REFRESH_JOB_RUN_ID),
		]);
		const types: string[] = [];
		const fetchMock = vi.spyOn(globalThis,"fetch").mockImplementation(async input => {
			types.push(new URL(String(input)).searchParams.get("with_watch_monetization_types")!);
			return Response.json({page:1,total_pages:1,results:[{id:42},{id:42}]});
		});
		try {
			await processTmdbProviderRefreshDiscoveryMessage(env, {
				kind:"tmdb-provider-refresh-discovery",jobRunId:PROVIDER_REFRESH_JOB_RUN_ID,
				endDate:"2026-12-20",messageId:"first",attempt:1,
			});
			await processTmdbProviderRefreshDiscoveryMessage(env,send.mock.calls[0][0]);
			await processTmdbProviderRefreshDiscoveryMessage(env,send.mock.calls[1][0]);
			expect(types).toEqual(["flatrate","ads","rent|buy"]);
			expect(await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM us_paid_movies").first("n")).toBe(1);
			expect(await testEnv.DB.prepare("SELECT load_run_id FROM us_paid_snapshot").first("load_run_id")).toBe("live");
			expect(send.mock.calls[2][0].attempt).toBe(2);
		} finally {
			fetchMock.mockRestore();
		}
	});

	it("separates ads and subscriptions and reads paid offers only from the published snapshot", async () => {
		const env = { DB: testEnv.DB } as Env;
		await testEnv.DB.batch([
			testEnv.DB.prepare("CREATE TABLE movie_list_items(tmdb_id INTEGER PRIMARY KEY, imdb_rating REAL)"),
			testEnv.DB.prepare(`INSERT INTO movie_watch_providers
				(tmdb_id, provider_id, region, promotion_run_id, promoted_at) VALUES
				(1,8,'US','live',CURRENT_TIMESTAMP), (2,-1,'US','live',CURRENT_TIMESTAMP),
				(3,8,'US','live',CURRENT_TIMESTAMP), (3,-1,'US','live',CURRENT_TIMESTAMP),
				(4,8,'CA','live',CURRENT_TIMESTAMP)`),
			testEnv.DB.prepare("INSERT INTO us_paid_movies VALUES ('live',4),('live',3),('partial',5)"),
		]);
		expect((await getMovieCardDataByTmdbId(env, 4)).available_to_rent_or_buy).toBeNull();
		await testEnv.DB.prepare("INSERT INTO us_paid_snapshot VALUES (1,'live',2)").run();
		await testEnv.DB.prepare("INSERT INTO us_theater_movies VALUES (3),(5)").run();
		const cards = await getMovieCardDataByTmdbIds(env, [1,2,3,4,5]);
		expect(cards.map(card => card.available_in_theaters)).toEqual([false,false,true,false,true]);
		expect(cards.map(card => [card.available_with_subscription,card.available_with_ads,
			card.available_to_rent_or_buy,card.available_without_rent_or_purchase])).toEqual([
			[true,false,false,true], [false,true,false,true], [true,true,true,true],
			[false,false,true,false], [false,false,false,false],
		]);
		for (const card of cards) expect(await getMovieCardDataByTmdbId(env,card.tmdb_id)).toEqual(card);
	});

	it.each([
		["cron", false], ["manual", false], ["cron", true],
	] as const)("includes theaters in %s validation (incomplete feed: %s)", async (trigger, incomplete) => {
		const sendBatch = vi.fn().mockResolvedValue(undefined);
		const env = {
			DB: testEnv.DB,
			CACHE_WARM_QUEUE: { sendBatch },
			JOB_NOTIFICATION_EMAIL_ENABLED: "false",
		} as unknown as Env;

		await testEnv.DB.prepare(
			`INSERT INTO import_job_runs (
				job_run_id,
				job_name,
				status,
				trigger,
				selected_count,
				queued_count,
				processed_count,
				error_count,
				ended_at,
				result_json
			 ) VALUES (?, 'tmdb-provider-refresh', 'complete', ?, 2, 2, 2, 0, CURRENT_TIMESTAMP, '{}')`,
		)
			.bind(PROVIDER_REFRESH_JOB_RUN_ID, trigger)
			.run();

		await testEnv.DB.prepare(
			`INSERT INTO movie_watch_providers (
				tmdb_id, provider_id, region, promotion_run_id, promoted_at
			 ) VALUES
				(101, 10, 'US', 'previous-provider-apply', CURRENT_TIMESTAMP),
				(101, 99, 'US', 'previous-provider-apply', CURRENT_TIMESTAMP),
				(303, -1, 'US', 'previous-provider-apply', CURRENT_TIMESTAMP),
				(999, 999, 'US', 'previous-provider-apply', CURRENT_TIMESTAMP)`,
		).run();

		await testEnv.DB.prepare(
			`INSERT INTO tmdb_us_flatrate_movies_staging (tmdb_id, load_run_id)
			 VALUES (101, ?), (404, ?)`,
		)
			.bind(PROVIDER_REFRESH_JOB_RUN_ID, PROVIDER_REFRESH_JOB_RUN_ID)
			.run();
		await testEnv.DB.prepare(
			`INSERT INTO tmdb_us_ads_refresh_candidates (tmdb_id, load_run_id)
			 VALUES (202, ?)`,
		)
			.bind(PROVIDER_REFRESH_JOB_RUN_ID)
			.run();
		await testEnv.DB.prepare(
			`INSERT INTO movie_watch_provider_changes_staging (
				load_run_id, tmdb_id, provider_id, region, change_type
			 ) VALUES
				(?, 101, 11, 'US', 'add'),
				(?, 101, 99, 'US', 'remove'),
				(?, 404, 12, 'US', 'add')`,
		)
			.bind(
				PROVIDER_REFRESH_JOB_RUN_ID,
				PROVIDER_REFRESH_JOB_RUN_ID,
				PROVIDER_REFRESH_JOB_RUN_ID,
			)
			.run();

		await testEnv.DB.prepare("INSERT INTO us_paid_movies VALUES (?,123),('other',456)").bind(PROVIDER_REFRESH_JOB_RUN_ID).run();
		const started = await continueIndependentProviderAvailabilityCycle(
			env,
			PROVIDER_REFRESH_JOB_RUN_ID,
		);

		expect(await testEnv.DB.prepare("SELECT load_run_id,movie_count FROM us_paid_snapshot").first()).toEqual({
			load_run_id: PROVIDER_REFRESH_JOB_RUN_ID, movie_count: 1,
		});
		expect(started).toMatchObject({
			started: true,
			providerRefreshJobRunId: PROVIDER_REFRESH_JOB_RUN_ID,
		});
		expect(sendBatch).toHaveBeenCalled();

		const { results: liveRows } = await testEnv.DB.prepare(
			`SELECT tmdb_id, provider_id, promotion_run_id
			 FROM movie_watch_providers
			 ORDER BY tmdb_id, provider_id`,
		).all<{
			tmdb_id: number;
			provider_id: number;
			promotion_run_id: string;
		}>();

		expect(liveRows).toEqual([
			{
				tmdb_id: 101,
				provider_id: 10,
				promotion_run_id: "previous-provider-apply",
			},
			{
				tmdb_id: 101,
				provider_id: 11,
				promotion_run_id: started.providerPromotionJobRunId,
			},
			{
				tmdb_id: 202,
				provider_id: -1,
				promotion_run_id: started.providerPromotionJobRunId,
			},
			{
				tmdb_id: 404,
				provider_id: 12,
				promotion_run_id: started.providerPromotionJobRunId,
			},
		]);

		const cacheRun = await testEnv.DB.prepare(
			`SELECT job_run_id, status, selected_count, result_json
			 FROM import_job_runs
			 WHERE job_run_id = ?`,
		)
			.bind(started.cacheWarmJobRunId)
			.first<{
				job_run_id: string;
				status: string;
				selected_count: number;
				result_json: string;
			}>();
		const cacheResult = JSON.parse(cacheRun?.result_json ?? "{}") as Record<
			string,
			unknown
		>;

		expect(cacheRun?.status).toBe("queued");
		expect(cacheResult).toMatchObject({
			sourceKind: "provider-refresh",
			providerRefreshJobRunId: PROVIDER_REFRESH_JOB_RUN_ID,
			providerPromotionJobRunId: started.providerPromotionJobRunId,
		});

		await testEnv.DB.prepare(
			`UPDATE import_job_runs
			 SET status = 'complete',
			     processed_count = selected_count,
			     error_count = 0,
			     ended_at = CURRENT_TIMESTAMP
			 WHERE job_run_id = ?`,
		)
			.bind(started.cacheWarmJobRunId)
			.run();

		await testEnv.DB.prepare("UPDATE import_job_runs SET started_at='2026-12-23 02:15:00' WHERE job_run_id=?").bind(PROVIDER_REFRESH_JOB_RUN_ID).run();
		await testEnv.DB.prepare("INSERT INTO us_theater_refresh VALUES (1,'2026-12-22',1)").run();
		await testEnv.DB.prepare("INSERT INTO us_theater_movies VALUES (66)").run();
		Object.assign(env, {
			TMDB_API_KEY: "test-key", JOB_NOTIFICATION_EMAIL_ENABLED: "true",
			JOB_NOTIFICATION_EMAIL_FROM: "from@example.test", JOB_NOTIFICATION_EMAIL_TO: "to@example.test",
			JOB_SMTP_HOST: "example.test", JOB_SMTP_USERNAME: "test", JOB_SMTP_PASSWORD: "test",
		});
		const mail = vi.mocked(sendSmtpEmail).mockReset().mockResolvedValue({
			messageId: "mock", smtpAcceptedReply: "250 accepted",
		});
		const fetchTheaters = vi.spyOn(globalThis,"fetch").mockResolvedValue(Response.json({
			page:1,total_pages:1,results:incomplete ? [] : [{id:77,release_date:"2020-01-01"},{id:88,release_date:"2099-01-01"}],
		}));
		await finalizeProviderAvailabilityCycleForCacheRun(
			env,
			started.cacheWarmJobRunId as string,
		);

		fetchTheaters.mockRestore();
		const messages = mail.mock.calls.map(call => call[1]);
		expect(messages).toHaveLength(2);
		const outcome = incomplete ? "FAILED" : "SUCCESS";
		expect(messages[0].subject).toContain(outcome + ": In Theaters Refresh");
		expect(messages[1].subject).toContain("Provider Refresh Job Summary Report: " + outcome);
		expect(messages[1].text).toContain("In Theaters: " + (incomplete ? "failed" : "complete"));
		expect(messages[1].text).toContain("Theater movies verified: " + (incomplete ? "unverified" : "1"));
		expect(messages[1].text).toContain("Theater duration:");
		expect(messages[1].text).toContain("Started at: 2026-12-23 02:15:00");
		if (incomplete) expect(messages[1].text).toContain("Incomplete US theatrical results");
		await finalizeProviderAvailabilityCycleForCacheRun(env, started.cacheWarmJobRunId as string);
		expect(await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM import_job_runs WHERE job_name='us-theaters-refresh'").first("n")).toBe(1);
		const summary = await testEnv.DB.prepare(
			"SELECT selected_count,processed_count,status,last_error FROM import_job_runs WHERE job_name='provider-availability-validation'",
		).first();
		expect(summary).toMatchObject({selected_count:4,processed_count:4,status:incomplete ? "failed" : "complete"});
		if (incomplete) {
			expect(summary?.last_error).toContain("In Theaters failed");
			expect(await testEnv.DB.prepare("SELECT tmdb_id FROM us_theater_movies").first("tmdb_id")).toBe(66);
			expect(await testEnv.DB.prepare("SELECT status FROM import_job_runs WHERE job_name='us-theaters-refresh'").first("status")).toBe("failed");
			return;
		}
		expect(await testEnv.DB.prepare("SELECT status,trigger,updated_count FROM import_job_runs WHERE job_name='us-theaters-refresh'").first()).toEqual({status:"complete",trigger,updated_count:1});
		expect(await testEnv.DB.prepare("SELECT through_date FROM us_theater_refresh").first("through_date")).toBe("2026-12-22");
		expect((await testEnv.DB.prepare("SELECT tmdb_id FROM us_theater_movies").all()).results).toEqual([{tmdb_id:77}]);
		const validation = await testEnv.DB.prepare(
			`SELECT status, error_count, result_json
			 FROM import_job_runs
			 WHERE job_name = 'provider-availability-validation'`,
		).first<{
			status: string;
			error_count: number;
			result_json: string;
		}>();
		const validationResult = JSON.parse(
			validation?.result_json ?? "{}",
		) as Record<string, unknown>;
		const remainingLocks = await testEnv.DB.prepare(
			"SELECT COUNT(*) AS count FROM import_job_locks",
		).first<{ count: number }>();

		expect(validation?.status).toBe("complete");
		expect(validation?.error_count).toBe(0);
		expect(validationResult).toMatchObject({
			providerRefreshJobRunId: PROVIDER_REFRESH_JOB_RUN_ID,
			providerPromotionJobRunId: started.providerPromotionJobRunId,
			cacheWarmJobRunId: started.cacheWarmJobRunId,
			issueCount: 0,
			theaterStatus: "complete",
			theaterMovieCount: 1,
			theaterJobRunId: expect.stringContaining("us-theaters-refresh"),
			theaterDurationMs: expect.any(Number),
			cycleDurationMs: expect.any(Number),
		});
		expect(remainingLocks?.count).toBe(0);
	});

	it("completes without rewriting live relationships when TMDB has not changed", async () => {
		const sendBatch = vi.fn().mockResolvedValue(undefined);
		const env = {
			DB: testEnv.DB,
			CACHE_WARM_QUEUE: { sendBatch },
			JOB_NOTIFICATION_EMAIL_ENABLED: "false",
		} as unknown as Env;

		await testEnv.DB.prepare(
			`INSERT INTO import_job_runs (
				job_run_id,
				job_name,
				status,
				trigger,
				selected_count,
				queued_count,
				processed_count,
				error_count,
				ended_at,
				result_json
			 ) VALUES (?, 'tmdb-provider-refresh', 'complete', 'cron', 1, 1, 1, 0, CURRENT_TIMESTAMP, '{}')`,
		)
			.bind(PROVIDER_REFRESH_JOB_RUN_ID)
			.run();
		await testEnv.DB.prepare(
			`INSERT INTO movie_watch_providers (
				tmdb_id, provider_id, region, promotion_run_id, promoted_at
			 ) VALUES
				(101, 10, 'US', 'last-good-provider-apply', CURRENT_TIMESTAMP),
				(202, -1, 'US', 'last-good-provider-apply', CURRENT_TIMESTAMP)`,
		).run();
		await testEnv.DB.prepare(
			`INSERT INTO tmdb_us_flatrate_movies_staging (tmdb_id, load_run_id)
			 VALUES (101, ?)`,
		)
			.bind(PROVIDER_REFRESH_JOB_RUN_ID)
			.run();
		await testEnv.DB.prepare(
			`INSERT INTO tmdb_us_ads_refresh_candidates (tmdb_id, load_run_id)
			 VALUES (202, ?)`,
		)
			.bind(PROVIDER_REFRESH_JOB_RUN_ID)
			.run();

		const started = await continueIndependentProviderAvailabilityCycle(
			env,
			PROVIDER_REFRESH_JOB_RUN_ID,
		);
		const promotion = await testEnv.DB.prepare(
			`SELECT updated_count, result_json
			 FROM import_job_runs
			 WHERE job_run_id = ?`,
		)
			.bind(started.providerPromotionJobRunId)
			.first<{ updated_count: number; result_json: string }>();
		const promotionResult = JSON.parse(
			promotion?.result_json ?? "{}",
		) as Record<string, unknown>;
		const { results: liveRows } = await testEnv.DB.prepare(
			`SELECT tmdb_id, provider_id, promotion_run_id
			 FROM movie_watch_providers
			 ORDER BY tmdb_id, provider_id`,
		).all();

		expect(started.started).toBe(true);
		expect(promotion?.updated_count).toBe(0);
		expect(promotionResult).toMatchObject({
			providerRelationshipAdditionCount: 0,
			providerRelationshipRemovalCount: 0,
			pendingAvailabilityRelationshipCount: 0,
		});
		expect(liveRows).toEqual([
			{
				tmdb_id: 101,
				provider_id: 10,
				promotion_run_id: "last-good-provider-apply",
			},
			{
				tmdb_id: 202,
				provider_id: -1,
				promotion_run_id: "last-good-provider-apply",
			},
		]);
	});

	it("records a failed refresh without changing live providers or warming cache", async () => {
		const sendBatch = vi.fn().mockResolvedValue(undefined);
		const env = {
			DB: testEnv.DB,
			CACHE_WARM_QUEUE: { sendBatch },
			JOB_NOTIFICATION_EMAIL_ENABLED: "false",
		} as unknown as Env;

		await testEnv.DB.prepare(
			`INSERT INTO import_job_runs (
				job_run_id,
				job_name,
				status,
				trigger,
				selected_count,
				queued_count,
				processed_count,
				error_count,
				ended_at,
				last_error,
				result_json
			 ) VALUES (?, 'tmdb-provider-refresh', 'failed', 'cron', 2, 2, 1, 1, CURRENT_TIMESTAMP, 'provider request failed', '{}')`,
		)
			.bind(PROVIDER_REFRESH_JOB_RUN_ID)
			.run();
		await testEnv.DB.prepare(
			`INSERT INTO movie_watch_providers (
				tmdb_id, provider_id, region, promotion_run_id, promoted_at
			 ) VALUES (999, 999, 'US', 'last-good-provider-apply', CURRENT_TIMESTAMP)`,
		).run();

		const result = await continueIndependentProviderAvailabilityCycle(
			env,
			PROVIDER_REFRESH_JOB_RUN_ID,
		);
		const liveRow = await testEnv.DB.prepare(
			`SELECT tmdb_id, provider_id, promotion_run_id
			 FROM movie_watch_providers`,
		).first<{
			tmdb_id: number;
			provider_id: number;
			promotion_run_id: string;
		}>();
		const validation = await testEnv.DB.prepare(
			`SELECT status, error_count
			 FROM import_job_runs
			 WHERE job_name = 'provider-availability-validation'`,
		).first<{ status: string; error_count: number }>();
		const downstreamCount = await testEnv.DB.prepare(
			`SELECT COUNT(*) AS count
			 FROM import_job_runs
			 WHERE job_name IN ('movie-watch-providers-promote', 'cache-warm-search')`,
		).first<{ count: number }>();

		expect(result).toEqual({
			started: false,
			reason: "provider_refresh_not_successful",
		});
		expect(liveRow).toEqual({
			tmdb_id: 999,
			provider_id: 999,
			promotion_run_id: "last-good-provider-apply",
		});
		expect(validation).toEqual({ status: "failed", error_count: 4 });
		expect(downstreamCount?.count).toBe(0);
		expect(sendBatch).not.toHaveBeenCalled();
	});
});
