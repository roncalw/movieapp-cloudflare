import type { Env } from "../shared/types";
import { readWithD1OverloadRetry } from "../shared/d1Overload";

export const MOVIE_LIST_BUILD_INSERT_CHUNK_ROWS = 1000;

type MovieTable = "tmdb_movies_staging" | "movie_list_items" | "movie_genres" | "movie_genres_staging";

// Keep each read small even when few records qualify. All relationships for a
// movie stay in one range, so adding distinct movie counts remains accurate.
export async function scanMovieRanges(
	env: Env,
	table: MovieTable,
	readRange: (after: number, through: number) => Promise<void>,
) {
	const maximum = await readWithD1OverloadRetry(() => env.DB.prepare(
		`SELECT COALESCE(MAX(tmdb_id), 0) AS maximum FROM ${table}`,
	).first<{ maximum: number }>());
	if (!maximum) throw new Error(`Missing upper bound for ${table}`);
	for (let after = 0; after < maximum.maximum; after += 25_000) {
		const start = Date.now();
		await readRange(after, Math.min(after + 25_000, maximum.maximum));
		await pauseBetweenBatches(start);
	}
}

// Both staging tables start their primary key with the import ID. Resume
// immediately after the last key so each page reads only its own entries.
// A growing backlog must not make any single statement more expensive.
export async function countStagedMovies(
	env: Env,
	table: "imdb_ratings_staging_by_run" | "tmdb_movie_popularity_staging",
	runId: string,
) {
	const key = table === "imdb_ratings_staging_by_run" ? "imdb_id" : "tmdb_id";
	const limit = 50_000;
	let cursor: string | number | null = null;
	let count = 0;
	while (true) {
		const bindings: (string | number)[] = [runId];
		if (cursor !== null) bindings.push(cursor);
		const start = Date.now();
		const page = await readWithD1OverloadRetry(() => env.DB.prepare(
			`SELECT COUNT(*) AS total, MAX(item) AS lastId FROM (
				SELECT ${key} AS item FROM ${table}
				WHERE load_run_id = ? ${cursor === null ? "" : `AND ${key} > ?`}
				ORDER BY ${key} LIMIT ?
			)`,
		).bind(...bindings, limit).first<{ total: number; lastId: string | number | null }>());
		if (!page) throw new Error(`Missing staging count for ${runId}`);
		count += page.total;
		if (page.total < limit) return count;
		if (page.lastId === null || page.lastId === cursor) throw new Error("Staging count stopped advancing");
		cursor = page.lastId;
		await pauseBetweenBatches(start);
	}
}

export async function pauseBetweenBatches(start: number) {
	// Give the shared database time between expensive reads. D1 can accept
	// the last read and then reject the next job's first bookkeeping write.
	const pause = Math.min(1000, Date.now() - start);
	if (pause > 0) await new Promise(resolve => setTimeout(resolve, pause));
}
