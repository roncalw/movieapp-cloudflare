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
