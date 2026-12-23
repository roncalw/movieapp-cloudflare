import { getUsTheaterPage } from '../externalApis/tmdbClient';
import type { Env } from '../shared/types';

// This is a national release window. TMDB does not supply local showtimes.
export async function discoverUsTheaters(env: Env, now: number) {
	const end = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(now);
	const start = new Date(Date.parse(end) - 41 * 86400000).toISOString().slice(0, 10);
	const ids = new Set<number>();
	let pages = 1;
	for (let page = 1; page <= pages; page++) {
		const data = await getUsTheaterPage(env, start, end, page);
		if (page === 1) pages = data.total_pages;
		if (!Number.isInteger(pages) || pages < 1 || pages > 500 || data.total_pages !== pages || data.page !== page || !data.results.length) {
			throw new Error('Incomplete US theatrical results on page ' + page);
		}
		for (const { id, release_date } of data.results) {
			if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid theatrical movie ID');
			if (release_date && release_date <= end) ids.add(id);
		}
	}
	// Some TMDB pages omit individual titles. Require every page and reject
	// a truncated response before replacing the last working list.
	if (!ids.size || ids.size < (pages - 1) * 20 * 0.9) throw new Error('Incomplete US theatrical list');
	return { end, start, pages, ids: [...ids] };
}

export async function refreshUsTheaters(env: Env, now: number) {
	const { end, start, pages, ids } = await discoverUsTheaters(env, now);
	const prior = await env.DB.prepare('SELECT through_date, movie_count FROM us_theater_refresh WHERE id=1').first<{
		through_date: string;
		movie_count: number;
	}>();
	if (prior && prior.through_date > end) return { end, skipped: true };
	// A sharp drop can indicate an incomplete feed even when pagination succeeds.
	if (prior && ids.length < prior.movie_count / 2) throw new Error('US theatrical count dropped by more than half');
	await env.DB.batch([
		env.DB.prepare('DELETE FROM us_theater_movies'),
		env.DB.prepare('INSERT INTO us_theater_movies SELECT value FROM json_each(?)').bind(JSON.stringify(ids)),
		env.DB.prepare('INSERT OR REPLACE INTO us_theater_refresh VALUES (1, ?, ?)').bind(end, ids.length),
	]);
	return { start, end, pages, movies: ids.length };
}
