import { env } from "cloudflare:test";
import { beforeEach, expect, it } from "vitest";
import { getMovieListCurrentCounts, getMovieListPotentialLoadCounts } from "../src/imports/movieListLoadCounts";
import type { Env } from "../src/shared/types";
const e=env as unknown as Env; const db=e.DB;
beforeEach(async () => {
	await db.batch([
		db.prepare('CREATE TABLE movie_list_items (tmdb_id INTEGER PRIMARY KEY, imdb_rating REAL, imdb_vote_count INTEGER, release_date TEXT, us_certification TEXT, popularity REAL)'),
		db.prepare('CREATE TABLE tmdb_movies_staging (tmdb_id INTEGER PRIMARY KEY, imdb_id TEXT, release_date TEXT, us_certification TEXT, popularity REAL, tmdb_enriched_at TEXT, tmdb_enrichment_error TEXT, poster_path TEXT)'),
		db.prepare('CREATE TABLE imdb_ratings_staging (imdb_id TEXT PRIMARY KEY, average_rating REAL, num_votes INTEGER)'),
		db.prepare('CREATE TABLE movie_genres (tmdb_id INTEGER, genre_id INTEGER)'),
		db.prepare('CREATE TABLE movie_genres_staging (tmdb_id INTEGER, genre_id INTEGER)'),
		db.prepare('CREATE TABLE movie_watch_providers (tmdb_id INTEGER, provider_id INTEGER, region TEXT)'),
		db.prepare("INSERT INTO movie_list_items VALUES (1,7,100,'2020','R',1),(2,NULL,NULL,NULL,NULL,0)"),
		db.prepare("INSERT INTO tmdb_movies_staging VALUES (1,'tt1','2020','R',1,'now',NULL,'poster'),(2,'tt2','2021',NULL,NULL,'now',NULL,'poster'),(3,'tt1','2020','R',1,'now',NULL,''),(4,'tt1','2020','R',1,NULL,NULL,'poster'),(5,'tt1','2020','R',1,'now','missing','poster')"),
		db.prepare("INSERT INTO imdb_ratings_staging VALUES ('tt1',7,100)"),
		db.prepare('INSERT INTO movie_genres VALUES (1,1),(1,2),(2,1)'),
		db.prepare('INSERT INTO movie_genres_staging VALUES (1,1),(1,2),(2,1),(3,1)'),
		db.prepare("INSERT INTO movie_watch_providers VALUES (1,8,'US'),(1,9,'US'),(1,-1,'US'),(2,-1,'US'),(3,8,'CA')"),
	]);
});
it('preserves distinct movies, all relationships, US filtering, and the ads marker', async () => {
	expect(await getMovieListCurrentCounts(e)).toEqual({count:2,imdbRatingCount:1,imdbVoteCount:1,releaseDateCount:1,certificationCount:1,popularityCount:2,genreCount:3,genrePerMovieCount:2,watchProviderCount:2,watchProviderPerMovieCount:1,adsSupportedMovieCount:2,totalAvailabilityRelationshipCount:4,availabilityPerMovieCount:2});
});
it('preserves potential-load eligibility, missing IMDb matches, and null popularity fallback', async () => {
	expect(await getMovieListPotentialLoadCounts(e)).toEqual({count:2,imdbRatingCount:1,imdbVoteCount:1,releaseDateCount:2,certificationCount:1,popularityCount:2,genreCount:4,genrePerMovieCount:3,watchProviderCount:2,watchProviderPerMovieCount:1,adsSupportedMovieCount:2,totalAvailabilityRelationshipCount:4,availabilityPerMovieCount:2});
});
it('returns zero counts for empty inputs', async () => {
	await db.batch(['movie_list_items','tmdb_movies_staging','imdb_ratings_staging','movie_genres','movie_genres_staging','movie_watch_providers'].map(table=>db.prepare(`DELETE FROM ${table}`)));
	for(const counts of [await getMovieListCurrentCounts(e),await getMovieListPotentialLoadCounts(e)])expect(Object.values(counts).every(n=>n===0)).toBe(true);
});

it("checks only the chosen ratings import, including movies across range boundaries", async () => {
	await db.batch([
		db.prepare("CREATE TABLE imdb_ratings_staging_by_run (load_run_id TEXT, imdb_id TEXT, average_rating REAL, num_votes INTEGER, PRIMARY KEY(load_run_id, imdb_id))"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run VALUES ('older','tt1',6,1),('chosen','tt2',8,200)"),
		db.prepare("INSERT INTO tmdb_movies_staging VALUES (25000,'tt2','2026',NULL,2,'now',NULL,'poster'),(25001,'tt2','2026',NULL,2,'now',NULL,'poster')"),
		db.prepare("INSERT INTO movie_genres_staging VALUES (25000,1),(25000,2),(25001,1)"),
	]);
	const counts = await getMovieListPotentialLoadCounts(e, {
		mode: "run-separated", run: { job_run_id: "chosen" } as import("../src/jobs/importJobRuns").ImportJobRunRow,
	});
	expect(counts).toMatchObject({ count: 4, imdbRatingCount: 3, imdbVoteCount: 3, genreCount: 7, genrePerMovieCount: 5 });
});
