import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import initial from '../migrations/0026_add_tmdb_popularity_staging.sql?raw';
import { clearInterruptedCheck, copyPopularity, storageState, switchPopularity } from '../scripts/popularityStorage.mjs';
import type { Env } from '../src/shared/types';

const db = (env as unknown as Env).DB;
const table = 'tmdb_movie_popularity_staging';
const run = (sql: string) => db.prepare(sql).run();
const rows = async () => (await db.prepare(`SELECT * FROM ${table} ORDER BY load_run_id,tmdb_id`).all()).results;

beforeEach(async () => {
	await run(initial);
	await run('CREATE TABLE import_job_runs(job_name TEXT, status TEXT)');
	await run(`INSERT INTO ${table} VALUES
		('a',1,1.25,'day1','t1'), ('a',300,5,'day1','t2'), ('a',9999,0,'day1','t3'),
		('b',1,4.23,'day2','t4'), ('b',34,3,'day2','t5'), ('failed',1,1,'day3','t6')`);
});

it('resumes across run boundaries and rolls back without losing any fields', async () => {
	const baseline = await rows();
	await expect(copyPopularity(db, { size: 2, progress: () => { throw Error('interrupted'); } })).rejects.toThrow('interrupted');
	expect(await copyPopularity(db, { size: 2 })).toBe(4);
	expect(await copyPopularity(db)).toBe(0);
	expect(await switchPopularity(db, 'switch', { size: 2 })).toBe(6);
	expect(await storageState(db)).toBe('switched');
	expect(await rows()).toEqual(baseline);
	expect(await switchPopularity(db, 'rollback', { size: 1 })).toBe(6);
	expect(await rows()).toEqual(baseline);
	expect(await storageState(db)).toBe('copying');
});

it('blocks incomplete copies, unexpected records and changed values', async () => {
	await copyPopularity(db);
	for (const sql of [
		`UPDATE ${table}_compact SET popularity=2 WHERE load_run_id='a'`,
		`UPDATE ${table}_compact SET popularity=(SELECT popularity FROM ${table} t
			WHERE t.load_run_id=${table}_compact.load_run_id AND t.tmdb_id=${table}_compact.tmdb_id), staged_at='changed'`,
		`DELETE FROM ${table}_compact WHERE load_run_id='a'`
	]) {
		await run(sql);
		await expect(switchPopularity(db, 'switch')).rejects.toThrow('mismatch');
		expect(await storageState(db)).toBe('copying');
	}
});

it('detects a change even if it occurs after both comparisons', async () => {
	await copyPopularity(db);
	await expect(switchPopularity(db, 'switch', { progress: async (_: number, source: string) => {
		if (source.endsWith('_compact')) await run(`UPDATE ${table} SET popularity=3 WHERE load_run_id='a'`);
	} })).rejects.toThrow(/CHECK/);
	expect(await storageState(db)).toBe('copying');
	expect((await rows())[0].popularity).toBe(3);
});

it('keeps incoming writes and rejects a stale rollback', async () => {
	await copyPopularity(db);
	await switchPopularity(db, 'switch');
	await run(`INSERT INTO ${table}(load_run_id,tmdb_id,popularity,source_export_date)
		VALUES ('new',1,4.7,'day4') ON CONFLICT(load_run_id,tmdb_id) DO UPDATE SET popularity=excluded.popularity`);
	await expect(switchPopularity(db, 'rollback')).rejects.toThrow('mismatch');
	expect(await storageState(db)).toBe('switched');
	expect(await rows()).toHaveLength(7);
});

it('checks the reverse direction for extra records and can recover from an interrupted check', async () => {
	await copyPopularity(db);
	await run('CREATE TABLE popularity_storage_check (token TEXT)');
	await clearInterruptedCheck(db);
	await run(`INSERT INTO ${table}_compact VALUES ('unexpected',1,1,'day1','t1')`);
	await expect(switchPopularity(db, 'switch')).rejects.toThrow('mismatch');
	expect(await rows()).toHaveLength(6);
});

it('blocks cutover when a build starts mid-check', async () => {
	await copyPopularity(db);
	await expect(switchPopularity(db, 'switch', { progress: async () => {
		await run("INSERT INTO import_job_runs VALUES ('movie-list-build','running')");
	} })).rejects.toThrow(/CHECK/);
	expect(await storageState(db)).toBe('copying');
});

it('blocks imports and builds in progress', async () => {
	await run("INSERT INTO import_job_runs VALUES ('movie-list-build','queued')");
	await expect(copyPopularity(db)).rejects.toThrow('active');
	expect(await storageState(db)).toBe('original');
});

it('recognizes a retired backup and protects the live snapshots against a repeat migration', async () => {
	const baseline = await rows();
	await copyPopularity(db);
	await switchPopularity(db, 'switch');
	await run(`DROP TABLE ${table}_original`);
	expect(await storageState(db)).toBe('retired');
	await expect(copyPopularity(db)).rejects.toThrow('retired');
	await expect(switchPopularity(db, 'switch')).rejects.toThrow('retired');
	await expect(switchPopularity(db, 'rollback')).rejects.toThrow('retired');
	expect(await rows()).toEqual(baseline);
});
