import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import {
	getNextMovieListImdbDifferenceChunk,
	getMovieListImdbDifferenceCount,
	updateMovieListImdbDifferenceChunk,
} from "../src/imports/movieListBuild";
import type { ImportJobRunRow } from "../src/jobs/importJobRuns";
import type { Env } from "../src/shared/types";

const testEnv = env as unknown as Env;
const db = testEnv.DB;
const sourceRun = {
	job_run_id: "sunday-imdb",
	started_at: "2026-09-06 01:00:00",
	ended_at: "2026-09-06 01:20:00",
} as ImportJobRunRow;
const source = { run: sourceRun, mode: "run-separated" as const };

beforeEach(async () => {
	await db.batch([
		db.prepare("CREATE TABLE movie_list_items (tmdb_id INTEGER PRIMARY KEY, imdb_rating REAL, imdb_vote_count INTEGER, last_refreshed_at TEXT)"),
		db.prepare("CREATE TABLE tmdb_movies_staging (tmdb_id INTEGER PRIMARY KEY, imdb_id TEXT)"),
		db.prepare("CREATE INDEX idx_tmdb_movies_staging_imdb_id ON tmdb_movies_staging(imdb_id)"),
		db.prepare("CREATE TABLE imdb_ratings_staging_by_run (load_run_id TEXT, imdb_id TEXT, average_rating REAL, num_votes INTEGER, PRIMARY KEY(load_run_id, imdb_id)) WITHOUT ROWID"),
		db.prepare("CREATE TABLE imdb_ratings_staging (imdb_id TEXT PRIMARY KEY, average_rating REAL, num_votes INTEGER, imported_at TEXT)"),
		db.prepare("WITH RECURSIVE ids(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM ids WHERE n<1003) INSERT INTO movie_list_items SELECT n, CASE WHEN n=1 THEN 7.5 ELSE 1 END, 100, 'unchanged' FROM ids"),
		db.prepare("INSERT INTO tmdb_movies_staging SELECT tmdb_id, 'tt' || tmdb_id FROM movie_list_items"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run SELECT 'sunday-imdb', imdb_id, 7.5, 100 FROM tmdb_movies_staging"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run SELECT 'other-run', imdb_id, 9.9, 999 FROM tmdb_movies_staging"),
		db.prepare("INSERT INTO imdb_ratings_staging SELECT imdb_id, 4.5, 200, '2026-09-06 01:10:00' FROM tmdb_movies_staging"),
	]);
});

describe("IMDb updates in bounded movie batches", () => {
	it("uses the exact source run, preserves unchanged/out-of-range rows, and resumes without rewriting completed rows", async () => {
		const first = await getNextMovieListImdbDifferenceChunk(testEnv, source, 0);
		expect(first).toEqual({ chunkRows: 1000, lastTmdbId: 1001 });
		expect(await updateMovieListImdbDifferenceChunk(testEnv, source, 0, 1001)).toBe(1000);
		expect(await db.prepare("SELECT imdb_rating, last_refreshed_at FROM movie_list_items WHERE tmdb_id=1").first()).toEqual({ imdb_rating: 7.5, last_refreshed_at: "unchanged" });
		expect(await db.prepare("SELECT imdb_rating FROM movie_list_items WHERE tmdb_id=1002").first()).toEqual({ imdb_rating: 1 });
		expect(await updateMovieListImdbDifferenceChunk(testEnv, source, 0, 1001)).toBe(0);
		expect(await getNextMovieListImdbDifferenceChunk(testEnv, source, 1001)).toEqual({ chunkRows: 2, lastTmdbId: 1003 });
		expect(await updateMovieListImdbDifferenceChunk(testEnv, source, 1001, 1003)).toBe(2);
		expect(await getNextMovieListImdbDifferenceChunk(testEnv, source, 0)).toEqual({ chunkRows: 0, lastTmdbId: null });
		expect(await db.prepare("SELECT COUNT(*) AS wrongSourceScores FROM movie_list_items WHERE imdb_rating <> 7.5 OR imdb_vote_count <> 100").first()).toEqual({ wrongSourceScores: 0 });
	});

	it("retains the legacy import time-window constraint", async () => {
		await db.prepare("UPDATE imdb_ratings_staging SET imported_at='2026-09-05 01:10:00' WHERE imdb_id='tt1003'").run();
		const legacy = { run: sourceRun, mode: "legacy-time-window" as const };
		expect(await updateMovieListImdbDifferenceChunk(testEnv, legacy, 1001, 1003)).toBe(1);
		expect(await db.prepare("SELECT imdb_rating FROM movie_list_items WHERE tmdb_id=1002").first()).toEqual({ imdb_rating: 4.5 });
		expect(await db.prepare("SELECT imdb_rating FROM movie_list_items WHERE tmdb_id=1003").first()).toEqual({ imdb_rating: 1 });
	});

	it("plans both batch operations as bounded movie lookups instead of full IMDb-run scans", async () => {
		const statements: string[] = [];
		const captureEnv = { DB: { prepare(sql: string) { statements.push(sql); return db.prepare(sql); } } } as unknown as Env;
		await getNextMovieListImdbDifferenceChunk(captureEnv, source, 0);
		await updateMovieListImdbDifferenceChunk(captureEnv, source, 0, 1001);
		for (const [index, sql] of statements.filter(sql => sql.includes("CROSS JOIN")).entries()) {
			const params = sql.includes("LIMIT ?") ? ["sunday-imdb", 0, 25000, 1000] : ["sunday-imdb", 0, 1001];
			const plan = await db.prepare("EXPLAIN QUERY PLAN " + sql).bind(...params).all<{ detail: string }>();
			const details = plan.results.map(row => row.detail).join("\n");
			expect(details).toContain("load_run_id=? AND imdb_id=?");
			expect(details).not.toContain("TEMP B-TREE");
			expect(details).not.toContain("PRIMARY KEY (load_run_id=?)");
		}
	});
});

it("counts differences across range boundaries without mixing source runs", async () => {
	await db.batch([
		db.prepare("INSERT INTO movie_list_items VALUES (25000,1,100,'old'),(25001,1,100,'old'),(50000,1,100,'old')"),
		db.prepare("INSERT INTO tmdb_movies_staging VALUES (25000,'tt25000'),(25001,'tt25001'),(50000,'missing')"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run VALUES ('sunday-imdb','tt25000',8,100),('sunday-imdb','tt25001',8,100),('other-run','missing',9,100)"),
	]);
	expect(await getMovieListImdbDifferenceCount(testEnv, source)).toBe(1004);
});

it("continues across empty comparison ranges to find later changed movies", async () => {
	await db.batch([
		db.prepare("UPDATE movie_list_items SET imdb_rating=7.5,imdb_vote_count=100"),
		db.prepare("INSERT INTO movie_list_items VALUES (100001,1,100,'old')"),
		db.prepare("INSERT INTO tmdb_movies_staging VALUES (100001,'tt100001')"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run VALUES ('sunday-imdb','tt100001',8,100)"),
	]);
	expect(await getNextMovieListImdbDifferenceChunk(testEnv,source,0)).toEqual({chunkRows:1,lastTmdbId:100001});
});
