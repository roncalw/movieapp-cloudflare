import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMovieListBuildReadiness } from "../src/imports/movieListBuild";
import { readWithD1OverloadRetry, waitAfterD1Overload } from "../src/shared/d1Overload";
import type { ImportJobRunRow } from "../src/jobs/importJobRuns";
import type { Env } from "../src/shared/types";
const db = (env as unknown as Env).DB;
const source = { mode: "run-separated" as const, run: { job_run_id: "selected" } as ImportJobRunRow };
beforeEach(async () => {
	await db.batch([
		db.prepare("CREATE TABLE tmdb_movies_staging (tmdb_id INTEGER PRIMARY KEY, tmdb_enriched_at TEXT, tmdb_enrichment_error TEXT, poster_path TEXT, imported_at TEXT)"),
		db.prepare("CREATE TABLE imdb_ratings_staging_by_run (load_run_id TEXT, imdb_id TEXT, PRIMARY KEY(load_run_id, imdb_id))"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run VALUES ('selected','tt1'),('selected','tt2'),('other','tt3')"),
		db.prepare("INSERT INTO tmdb_movies_staging VALUES (1,'2026-11-15',NULL,'poster','2026-11-15'),(2,'2026-11-01',NULL,'poster','2026-11-01'),(3,NULL,NULL,NULL,'2026-11-15'),(4,NULL,'missing',NULL,'2026-11-15'),(5,'2026-11-15',NULL,'','2026-11-15'),(6,'2026-11-15',NULL,NULL,'2026-11-15'),(7,'2026-11-01',NULL,'poster','2026-11-15')"),
	]);
});
afterEach(() => vi.useRealTimers());
describe("Movie List readiness and temporary overload", () => {
	it("preserves each readiness category and the changed-after boundary", async () => {
		expect(await getMovieListBuildReadiness(env as unknown as Env, '2026-11-08', source)).toEqual({tmdbRows:7, imdbRows:2, tmdbRowsMissingEnrichment:1, tmdbTerminalErrorRows:1, movieListCandidateRows:2});
		expect((await getMovieListBuildReadiness(env as unknown as Env, null, source)).movieListCandidateRows).toBe(3);
	});
	it("returns zero for empty tables", async () => {
		await db.batch([db.prepare('DELETE FROM tmdb_movies_staging'),db.prepare('DELETE FROM imdb_ratings_staging_by_run')]);
		expect(await getMovieListBuildReadiness(env as unknown as Env, null, source)).toEqual({tmdbRows:0, imdbRows:0, tmdbRowsMissingEnrichment:0, tmdbTerminalErrorRows:0, movieListCandidateRows:0});
	});
	it("waits beyond the overload window before retrying a read", async () => {
		vi.useFakeTimers();
		const read=vi.fn().mockRejectedValueOnce(new Error('D1_ERROR: D1 DB is overloaded')).mockResolvedValue(7);
		const pending=readWithD1OverloadRetry(read);
		await vi.advanceTimersByTimeAsync(14999);expect(read).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);expect(await pending).toBe(7);expect(read).toHaveBeenCalledTimes(2);
	});
	it("bounds retries and preserves a persistent database error", async () => {
		vi.useFakeTimers();const error=new Error('D1 DB is overloaded');const read=vi.fn().mockRejectedValue(error);
		const checked=expect(readWithD1OverloadRetry(read)).rejects.toBe(error);
		await vi.runAllTimersAsync();await checked;expect(read).toHaveBeenCalledTimes(3);
	});
	it("does not retry unrelated failures", async () => {
		const error=new Error('SQL syntax error');const read=vi.fn().mockRejectedValue(error);
		await expect(readWithD1OverloadRetry(read)).rejects.toBe(error);expect(read).toHaveBeenCalledOnce();expect(await waitAfterD1Overload(error)).toBe(false);
	});
});

it("keeps changes at both sides of a range boundary and skips unchanged ranges", async () => {
	await db.prepare("INSERT INTO tmdb_movies_staging VALUES (25000,'2026-11-15',NULL,'poster','2026-11-15'),(25001,'2026-11-15',NULL,'poster','2026-11-15'),(75001,'2026-11-01',NULL,'poster','2026-11-01')").run();
	const ranges: { after: number; through: number; count: number }[] = [];
	const result = await getMovieListBuildReadiness(env as unknown as Env, "2026-11-08", source, ranges);
	expect(result.movieListCandidateRows).toBe(4);
	expect(ranges).toEqual([{after: 0, through: 25000, count: 3}, {after: 25000, through: 50000, count: 1}]);
});

it("counts exact and partial staging pages without crossing into another run", async () => {
	const { countStagedMovies } = await import("../src/imports/movieListScan");
	await db.prepare("CREATE TABLE tmdb_movie_popularity_staging (load_run_id TEXT, tmdb_id INTEGER, PRIMARY KEY(load_run_id, tmdb_id))").run();
	await db.prepare(`WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<50000)
		INSERT INTO tmdb_movie_popularity_staging SELECT 'current', n*2 FROM ids`).run();
	const e = env as unknown as Env;
	expect(await countStagedMovies(e, "tmdb_movie_popularity_staging", "current")).toBe(50000);
	await db.prepare("INSERT INTO tmdb_movie_popularity_staging VALUES ('current', 200000), ('other', 300000)").run();
	expect(await countStagedMovies(e, "tmdb_movie_popularity_staging", "current")).toBe(50001);
});

it.each([true, false])("reconciles a rejected check insert before retrying (committed=%s)", async committed => {
	const { startPotentialLoadCheck } = await import("../src/imports/movieListLoadCounts");
	vi.useFakeTimers();
	const run = vi.fn().mockRejectedValueOnce(new Error("D1 DB is overloaded")).mockResolvedValue({});
	const first = vi.fn().mockResolvedValue(committed ? {status:"running"} : null);
	const bind = vi.fn(() => ({run, first}));
	const e = { DB: {prepare: () => ({bind})} } as unknown as Env;
	const pending = startPotentialLoadCheck(e, "check-id", "cron");
	await vi.advanceTimersByTimeAsync(14999);
	expect(run).toHaveBeenCalledOnce();
	await vi.advanceTimersByTimeAsync(1);
	await pending;
	expect(first).toHaveBeenCalledOnce();
	expect(run).toHaveBeenCalledTimes(committed ? 1 : 2);
	expect(bind.mock.calls.every(args => (args as unknown[])[0] === "check-id")).toBe(true);
});

it("writes a changed movie once and skips identical metadata when a build resumes", async () => {
	const { upsertMovieListItemsChunk } = await import("../src/imports/movieListBuild");
	await db.batch([
		...["title", "release_date", "us_certification", "original_language", "imdb_id", "popularity"]
			.map(field => db.prepare(`ALTER TABLE tmdb_movies_staging ADD COLUMN ${field} TEXT`)),
		db.prepare("ALTER TABLE imdb_ratings_staging_by_run ADD COLUMN average_rating REAL"),
		db.prepare("ALTER TABLE imdb_ratings_staging_by_run ADD COLUMN num_votes INTEGER"),
		db.prepare("CREATE TABLE tmdb_movie_popularity_staging(load_run_id TEXT, tmdb_id INTEGER, popularity REAL)"),
		db.prepare("CREATE TABLE movie_list_items(tmdb_id INTEGER PRIMARY KEY, title TEXT, poster_path TEXT, release_date TEXT, us_certification TEXT, imdb_rating REAL, imdb_vote_count INTEGER, popularity REAL, original_language TEXT, last_refreshed_at TEXT)"),
	]);
	const write = () => upsertMovieListItemsChunk(env as unknown as Env, 0, 1, null, source, source.run);
	expect(await write()).toBe(1);
	expect(await write()).toBe(0);
	await db.prepare("UPDATE tmdb_movies_staging SET title='changed' WHERE tmdb_id=1").run();
	expect(await write()).toBe(1);
	expect(await write()).toBe(0);
});
it.each(["committed","rejected","cancelled"])("reconciles a %s progress checkpoint", async situation => {
	const { saveMovieListProgress } = await import("../src/imports/movieListProgress");
	vi.useFakeTimers();
	const error = new Error("D1 DB is overloaded");
	const run = vi.fn().mockRejectedValueOnce(error).mockResolvedValue({});
	const first = vi.fn().mockResolvedValue({status: situation === "cancelled" ? "cancelled" : "running",
		selected_count: 2, processed_count: situation === "committed" ? 1 : 0, result_json: "{}"});
	const e = { DB: {prepare: () => ({bind: () => ({run, first})})} } as unknown as Env;
	const pending = saveMovieListProgress(e, "build", {selected:2, processed:1, result:{}});
	const checked = situation === "cancelled" ? expect(pending).rejects.toBe(error) : pending;
	await vi.advanceTimersByTimeAsync(15000);
	await checked;
	expect(run).toHaveBeenCalledTimes(situation === "rejected" ? 2 : 1);
});
