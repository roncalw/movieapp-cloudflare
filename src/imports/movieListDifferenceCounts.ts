import type { Env } from "../shared/types";
import { readWithD1OverloadRetry } from "../shared/d1Overload";

// Bound the ID space, not just the number of returned differences: a range
// with no differences must not scan the rest of a million-row snapshot.
export async function countMovieListRanges(
	env: Env,
	countRange: (after: number, through: number) => Promise<number>,
) {
	const maximum = await readWithD1OverloadRetry(() => env.DB.prepare(
		"SELECT COALESCE(MAX(tmdb_id), 0) AS maxTmdbId FROM movie_list_items",
	).first<{ maxTmdbId: number }>());
	let count = 0;
	for (let after = 0; after < (maximum?.maxTmdbId ?? 0); after += 25_000) {
		count += await readWithD1OverloadRetry(() => countRange(after, after + 25_000));
	}
	return count;
}

export async function countMovieListPopularityDifferences(env: Env, sourceRunId: string) {
	return countMovieListRanges(env, async (after, through) => {
		const row = await env.DB.prepare(
			`SELECT COUNT(*) AS candidateRows
			 FROM movie_list_items AS movie
			 CROSS JOIN tmdb_movie_popularity_staging AS popularity
			 ON popularity.load_run_id = ? AND popularity.tmdb_id = movie.tmdb_id
			 WHERE movie.tmdb_id > ? AND movie.tmdb_id <= ?
			 AND movie.popularity IS NOT popularity.popularity`,
		).bind(sourceRunId, after, through).first<{ candidateRows: number }>();
		return row?.candidateRows ?? 0;
	});
}
