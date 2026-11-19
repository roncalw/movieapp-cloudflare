import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { countMovieListPopularityDifferences } from "../src/imports/movieListDifferenceCounts";
import type { Env } from "../src/shared/types";
it('checks every range boundary, null-safe differences, and only the selected snapshot', async () => {
	const e=env as unknown as Env;const db=e.DB;
	await db.batch([
		db.prepare('CREATE TABLE movie_list_items (tmdb_id INTEGER PRIMARY KEY, popularity REAL)'),
		db.prepare('CREATE TABLE tmdb_movie_popularity_staging (load_run_id TEXT, tmdb_id INTEGER, popularity REAL, PRIMARY KEY(load_run_id,tmdb_id))'),
		db.prepare('INSERT INTO movie_list_items VALUES (1,1),(25000,0),(25001,NULL),(50000,0),(50001,1)'),
		db.prepare("INSERT INTO tmdb_movie_popularity_staging VALUES ('selected',1,1),('selected',25000,2),('selected',25001,0),('other',50000,9),('selected',50001,1)"),
	]);
	expect(await countMovieListPopularityDifferences(e,'selected')).toBe(2);
	await db.prepare('DELETE FROM movie_list_items').run();
	expect(await countMovieListPopularityDifferences(e,'selected')).toBe(0);
});
