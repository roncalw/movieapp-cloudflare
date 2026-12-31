// Run outside the Worker. No migration endpoint or extra scheduled job is needed.
const live = 'tmdb_movie_popularity_staging';
const compact = live + '_compact';
const original = live + '_original';
const guard = 'popularity_storage_check';
const columns = 'load_run_id, tmdb_id, popularity, source_export_date, staged_at';
const keys = 'load_run_id, tmdb_id';
const idle = `NOT EXISTS (SELECT 1 FROM import_job_runs
	WHERE job_name IN ('tmdb-popularity-refresh','movie-list-build')
	AND status IN ('queued','running'))`;

export async function storageState(db) {
	const { results } = await db.prepare(`SELECT name, sql FROM sqlite_master
		WHERE type='table' AND name IN (?,?,?,?)`).bind(live, compact, original, guard).all();
	const definitions = new Map(results.map(r => [r.name, r.sql]));
	const packed = name => /WITHOUT\s+ROWID/i.test(definitions.get(name));
	if (!definitions.has(live)) throw new Error('Missing live popularity table');
	if (definitions.has(guard)) return 'verification-interrupted';
	// Once the archive is retired, status remains available and the
	// migration commands must never recreate or swap the live table.
	if (packed(live) && !definitions.has(original) && !definitions.has(compact)) return 'retired';
	if (packed(live) && definitions.has(original) && !packed(original) && !definitions.has(compact)) return 'switched';
	if (!packed(live) && !definitions.has(original)) {
		if (!definitions.has(compact)) return 'original';
		if (packed(compact)) return 'copying';
	}
	throw new Error('Unexpected popularity table layout. Inspect before continuing.');
}

async function requireIdle(db) {
	if (!(await db.prepare('SELECT ' + idle + ' AS idle').first('idle'))) throw new Error('Popularity refresh or build is active');
}

export async function copyPopularity(db, { size = 5000, progress = async () => {} } = {}) {
	if (!Number.isInteger(size) || size < 1 || size > 5000) throw new Error('Invalid page size');
	const state = await storageState(db);
	if (!['original','copying'].includes(state)) throw new Error('Cannot copy in state ' + state);
	await requireIdle(db);
	if (state === 'original') {
		await db.prepare(`CREATE TABLE ${compact} (
			load_run_id TEXT NOT NULL, tmdb_id INTEGER NOT NULL,
			popularity REAL NOT NULL CHECK (popularity >= 0),
			source_export_date TEXT NOT NULL, staged_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			PRIMARY KEY (load_run_id, tmdb_id)
		) WITHOUT ROWID`).run();
	}
	// The last committed key is the checkpoint, even when a network timeout
	// hides the response. A new import behind that key fails verification.
	let copied = 0;
	while (true) {
		const cursor = await db.prepare(`SELECT ${keys} FROM ${compact} ORDER BY load_run_id DESC, tmdb_id DESC LIMIT 1`).first();
		const where = cursor ? 'WHERE (load_run_id, tmdb_id) > (?, ?)' : '';
		const args = cursor ? [cursor.load_run_id, cursor.tmdb_id] : [];
		await requireIdle(db);
		const { meta } = await db.prepare(`INSERT INTO ${compact} (${columns})
			SELECT ${columns} FROM ${live} ${where} ORDER BY ${keys} LIMIT ?`).bind(...args, size).run();
		copied += meta.changes;
		if (meta.changes) await progress(copied);
		if (meta.changes < size) return copied;
	}
}

// Check both directions. Equal row counts alone cannot detect a missing movie
// replaced by another ID, or an overwritten rating or timestamp.
async function compare(db, source, target, size, progress) {
	let cursor;
	let total = 0;
	while (true) {
		const where = cursor ? 'WHERE (load_run_id, tmdb_id) > (?, ?)' : '';
		const args = cursor ? [cursor.load_run_id, cursor.tmdb_id] : [];
		const page = await db.prepare(`WITH page AS MATERIALIZED (
			SELECT ${columns} FROM ${source} ${where} ORDER BY ${keys} LIMIT ?
		) SELECT p.load_run_id, p.tmdb_id, COUNT(*) OVER () AS n,
			SUM(t.tmdb_id IS NULL OR p.popularity IS NOT t.popularity
				OR p.source_export_date IS NOT t.source_export_date OR p.staged_at IS NOT t.staged_at)
				OVER () AS mismatches
			FROM page p LEFT JOIN ${target} t ON t.load_run_id=p.load_run_id AND t.tmdb_id=p.tmdb_id
			ORDER BY p.load_run_id DESC,p.tmdb_id DESC LIMIT 1`).bind(...args, size).first();
		if (!page) return total;
		if (page.mismatches) throw new Error('Snapshot mismatch in ' + source + ' after ' + total + ' rows');
		total += page.n;
		await progress(total, source);
		if (page.n < size) return total;
		cursor = page;
	}
}

// Install these only during verification. Imports can still write normally.
// Any mutation invalidates this pass, including changes to already checked pages.
function watchers(other) {
	return [live,other].flatMap(table => ['INSERT','UPDATE','DELETE'].map(event => ({
		name: 'watch_' + table + '_' + event, table, event
	})));
}

function cleanup(db) {
	return [...watchers(compact), ...watchers(original)].map(({ name }) =>
		db.prepare('DROP TRIGGER IF EXISTS ' + name)).concat(db.prepare('DROP TABLE ' + guard));
}

export async function clearInterruptedCheck(db) {
	if (await storageState(db) !== 'verification-interrupted') throw new Error('No interrupted check');
	await db.batch(cleanup(db));
}

export async function switchPopularity(db, direction, { size = 5000, progress = async () => {} } = {}) {
	const rollback = direction === 'rollback';
	if (!rollback && direction !== 'switch') throw new Error('Unknown direction');
	if (!Number.isInteger(size) || size < 1 || size > 5000) throw new Error('Invalid page size');
	const state = await storageState(db);
	if (state !== (rollback ? 'switched' : 'copying')) throw new Error('Cannot ' + direction + ' in state ' + state);
	await requireIdle(db);
	const other = rollback ? original : compact;
	const archive = rollback ? compact : original;
	const token = crypto.randomUUID();
	await db.batch([
		db.prepare(`CREATE TABLE ${guard}(token TEXT PRIMARY KEY, dirty INTEGER, valid INTEGER CHECK(valid=1))`),
		db.prepare(`INSERT INTO ${guard} VALUES (?,0,1)`).bind(token),
		...watchers(other).map(({ name, table, event }) => db.prepare(
			`CREATE TRIGGER ${name} AFTER ${event} ON ${table}
			WHEN (SELECT dirty FROM ${guard})=0 BEGIN UPDATE ${guard} SET dirty=1; END`))
	]);
	try {
		const rows = await compare(db, live, other, size, progress);
		if (rows !== await compare(db, other, live, size, progress)) throw new Error('Row counts changed');
		// A failed CHECK rolls back both renames. A concurrent writer either
		// invalidates this transaction or runs against the new live table.
		await db.batch([
			db.prepare(`INSERT INTO ${guard} SELECT 'cutover',0,
				EXISTS (SELECT 1 FROM ${guard} WHERE token=? AND dirty=0) AND ${idle}`).bind(token),
			...cleanup(db),
			db.prepare(`ALTER TABLE ${live} RENAME TO ${archive}`),
			db.prepare(`ALTER TABLE ${other} RENAME TO ${live}`)
		]);
		return rows;
	} catch (error) {
		if (await storageState(db) === 'verification-interrupted') {
			const owner = await db.prepare(`SELECT token FROM ${guard}`).first('token');
			if (owner === token) await clearInterruptedCheck(db);
		}
		throw error;
	}
}
