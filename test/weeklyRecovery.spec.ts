import { env } from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import { CACHE_WARM_GENRES } from "../src/cache/cacheGenreRegistry";
import { validateWeeklyImportPipeline, REQUIRED_WEEKLY_IMPORT_JOB_NAMES, MOVIE_LIST_SUCCESS_JOB_NAMES } from "../src/jobs/weeklyImportValidation";
import { sendSmtpEmail } from "../src/notifications/smtpClient";
import type { Env } from "../src/shared/types";
vi.mock("../src/notifications/smtpClient", () => ({ sendSmtpEmail: vi.fn() }));

const runDate = "2026-12-20";
const recovery = { movieListRunId: "movie-list-build-manual-recovery", cacheWarmRunId: "cache-warm-search-cron-recovery" };
const e = Object.assign({}, env, {
	DB: env.DB, JOB_NOTIFICATION_EMAIL_ENABLED: "true",
	JOB_NOTIFICATION_EMAIL_FROM: "from@example.test", JOB_NOTIFICATION_EMAIL_TO: "to@example.test",
	JOB_SMTP_HOST: "example.test", JOB_SMTP_USERNAME: "test", JOB_SMTP_PASSWORD: "test",
}) as unknown as Env;
const mail = vi.mocked(sendSmtpEmail);
const entries = CACHE_WARM_GENRES.reduce((n, genre) => n + genre.entries.length, 0);
beforeEach(async () => {
	mail.mockReset().mockResolvedValue({messageId: "mock", smtpAcceptedReply: "250 accepted"});
		await env.DB.prepare(`CREATE TABLE import_job_runs (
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
		)`).run();
	const add = (name: string, id: string, at: string, details: unknown, count = 1, status = "complete") =>
		env.DB.prepare(`INSERT INTO import_job_runs(job_run_id, job_name, trigger, status, started_at, ended_at,
			selected_count, processed_count, result_json, notification_sent_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, name, id.includes("-manual-") ? "manual" : "cron", status, at, at, count, count, JSON.stringify(details), at);
	const later = "2026-12-23 04:00:00";
	await env.DB.batch([
		...REQUIRED_WEEKLY_IMPORT_JOB_NAMES.slice(0,4).map(name => add(name, name, runDate + " 01:00:00", {})),
		add("movie-list-build", "failed-original", runDate + " 10:00:00", {}, 0, "cancelled"),
		...MOVIE_LIST_SUCCESS_JOB_NAMES.map(name => add(name, name, later, {})),
		add("movie-list-build", recovery.movieListRunId, later, {
			dependencyRunDate: runDate, imdbSourceJobRunId: "imdb-ratings", popularitySourceJobRunId: "tmdb-popularity-refresh",
			potentialLoadCheckJobRunId: "movie-list-potential-load-check", genrePromotion: {jobRunId: "movie-genres-promote"},
			currentCountSnapshot: {jobRunId: "movie-list-current-count-snapshot"},
		}),
		add("cache-warm-search", recovery.cacheWarmRunId, "2026-12-23 05:00:00", {
			selectedGenreKey: null, selectedGenres: CACHE_WARM_GENRES.map(g => g.key), movieListJobRunId: recovery.movieListRunId,
		}, entries),
	]);
});
it("validates all nine jobs across dates without rewriting the cancelled run or resending prior emails", async () => {
	const report = await validateWeeklyImportPipeline(e, "manual", {runDate, recovery});
	expect(report).toMatchObject({status: "complete", checkedJobCount: 9, issues: []});
	expect(mail).toHaveBeenCalledOnce();
	expect(mail.mock.calls[0][1].text).toContain("Manual recovery validation");
	expect(await env.DB.prepare("SELECT status FROM import_job_runs WHERE job_run_id='failed-original'").first("status")).toBe("cancelled");
});
it.each([
	"UPDATE import_job_runs SET status='cancelled' WHERE job_name='movie-genres-promote'",
	"UPDATE import_job_runs SET result_json=json_set(result_json,'$.movieListJobRunId','old') WHERE job_name='cache-warm-search'",
	"UPDATE import_job_runs SET selected_count=1, processed_count=1 WHERE job_name='cache-warm-search'",
	"DELETE FROM import_job_runs WHERE job_name='movie-list-current-count-snapshot'",
	"UPDATE import_job_runs SET result_json=json_set(result_json,'$.dependencyRunDate','2026-12-13') WHERE job_name='movie-list-build'",
])("reports failed recovery for %s", async sql => {
	await env.DB.prepare(sql).run();
	expect(await validateWeeklyImportPipeline(e, "manual", {runDate, recovery})).toMatchObject({status:"failed"});
	expect(mail.mock.calls[0][1].subject).toContain("FAILED");
});

it("verifies the normal scheduled path with the same child jobs and notification receipts", async () => {
	await env.DB.prepare(`UPDATE import_job_runs SET started_at=replace(started_at, '2026-12-23','2026-12-20'),
		ended_at=replace(ended_at, '2026-12-23','2026-12-20'), trigger='cron' WHERE job_run_id!='failed-original'`).run();
	await env.DB.prepare("DELETE FROM import_job_runs WHERE job_run_id='failed-original'").run();
	const report = await validateWeeklyImportPipeline(e, "cron", {runDate});
	expect(report).toMatchObject({status: "complete", checkedJobCount: 9, issues: []});
	expect(mail).toHaveBeenCalledOnce();
	expect(mail.mock.calls[0][1].text).not.toContain("Manual recovery");
});
