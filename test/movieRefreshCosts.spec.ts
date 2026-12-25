import { env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import legacy from '../migrations/0009_movie_list_search_covering_indexes.sql?raw';
import current from '../migrations/0031_reduce_refresh_write_amplification.sql?raw';
import retire from '../migrations/0040_remove_superseded_movie_sort_indexes.sql?raw';
import { copyPopularity } from '../scripts/popularityStorage.mjs';
import staging from '../migrations/0026_add_tmdb_popularity_staging.sql?raw';
import type { Env } from '../src/shared/types';

const db = (env as unknown as Env).DB;

async function apply(sql: string) {
	const statements = sql.replace(/--[^\n]*/g, '').split(';').map(s => s.trim()).filter(Boolean);
	await db.batch(statements.map(s => db.prepare(s)));
}

it('reduces writes without changing either sort order or the cost of reading filtered pages', async () => {
	await apply(`
		CREATE TABLE movie_list_items (
			tmdb_id INTEGER PRIMARY KEY, popularity REAL, imdb_rating REAL, imdb_vote_count INTEGER,
			release_date TEXT, us_certification TEXT, original_language TEXT, poster_path TEXT
		);
		CREATE INDEX idx_movie_list_items_popularity ON movie_list_items(popularity DESC);
		CREATE INDEX idx_movie_list_items_imdb_sort ON movie_list_items(imdb_rating DESC, imdb_vote_count DESC);
		CREATE INDEX idx_movie_list_items_imdb_vote_count ON movie_list_items(imdb_vote_count);
		${legacy}
		${current}
		WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<100)
		INSERT INTO movie_list_items SELECT n,n%8,n%5,n%7,'2026-01-01','PG',
			CASE WHEN n%3=0 THEN 'es' ELSE 'en' END,'poster' FROM ids;
	`);
	async function pages() {
		const results = [];
		for (const scope of ['search', 'language']) {
			for (const sort of ['popularity', 'imdb']) {
				const order = sort === 'imdb' ? 'imdb_rating DESC, imdb_vote_count DESC' : 'popularity DESC';
				const result = await db.prepare(`SELECT tmdb_id, popularity, imdb_rating FROM movie_list_items
					INDEXED BY idx_movie_list_items_${scope}_${sort}_v2_cover
					WHERE imdb_vote_count >= 2 ${scope === 'language' ? "AND original_language='es'" : ''}
					ORDER BY ${order}, tmdb_id LIMIT 10`).all();
				expect(result.results).toHaveLength(10);
				results.push([result.results, result.meta.rows_read]);
			}
		}
		return results;
	}
	async function updates() {
		const popularity = await db.prepare('UPDATE movie_list_items SET popularity=popularity+1').run();
		const ratings = await db.prepare('UPDATE movie_list_items SET imdb_rating=imdb_rating+1, imdb_vote_count=imdb_vote_count+1').run();
		return [popularity.meta.rows_written, ratings.meta.rows_written];
	}
	const before = await updates();
	const baseline = await pages();
	await apply(retire);
	expect(await pages()).toEqual(baseline);
	const after = await updates();
	expect(before[0] - after[0]).toBe(200);
	expect(before[1] - after[1]).toBe(300);
});

it('measures popularity staging with a composite storage key and isolates a failed delivery', async () => {
	await apply(staging);
	const table = 'tmdb_movie_popularity_staging';
	const compact = table + '_compact';
	await apply('CREATE TABLE import_job_runs (job_name TEXT, status TEXT);');
	await copyPopularity(db);
	const costs = [];
	for (const name of [table, compact]) {
		const insert = await db.prepare(`INSERT INTO ${name} (load_run_id,tmdb_id,popularity,source_export_date)
			VALUES ('previous',1,4,'2026-10-04'),('current',1,5,'2026-10-11'),('failed',1,6,'2026-10-18')`).run();
		const cleanup = await db.prepare(`DELETE FROM ${name} WHERE load_run_id='failed' AND tmdb_id BETWEEN 1 AND 10000`).run();
		const kept = await db.prepare(`SELECT popularity FROM ${name} ORDER BY load_run_id`).all();
		expect(kept.results).toEqual([{ popularity: 5 }, { popularity: 4 }]);
		costs.push([insert.meta.rows_written, cleanup.meta.rows_written]);
	}
	expect(costs).toEqual([[6, 1], [3, 1]]);
});
