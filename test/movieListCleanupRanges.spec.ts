import { env } from "cloudflare:test";
import { beforeEach, expect, it } from "vitest";
import { getOldStagingRowCount, prepareMovieListImdbCleanup } from "../src/imports/movieListBuildQueue";
import type { Env, MovieListBuildCleanupQueueMessage } from "../src/shared/types";
const e=env as unknown as Env;const db=e.DB;
function message(lower: string|null,upper: string|null): MovieListBuildCleanupQueueMessage {
	return {kind:'movie-list-build-cleanup',jobRunId:'build',messageId:'cleanup',lockOwner:'lock',stage:'imdb-cleanup',selectedRunId:'selected',previousAppliedRunId:'previous',lowerImdbIdInclusive:lower,upperImdbIdExclusive:upper};
}
beforeEach(async()=>{
	await db.batch([
		db.prepare('CREATE TABLE import_job_runs (job_run_id TEXT PRIMARY KEY, job_name TEXT, status TEXT)'),
		db.prepare('CREATE TABLE imdb_ratings_staging_by_run (load_run_id TEXT, imdb_id TEXT, PRIMARY KEY(load_run_id, imdb_id)) WITHOUT ROWID'),
		db.prepare("INSERT INTO import_job_runs VALUES ('selected','imdb-ratings','complete'),('previous','imdb-ratings','complete'),('active','imdb-ratings','running'),('old','imdb-ratings','complete')"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run SELECT job_run_id,'tt1005' FROM import_job_runs"),
		db.prepare("INSERT INTO imdb_ratings_staging_by_run VALUES ('old','tt0999'),('old','tt1010'),('old','malformed'),('old','zzz')"),
	]);
});
it('deletes only the selected old-ID range, preserving active and retained snapshots',async()=>{
	expect((await prepareMovieListImdbCleanup(e,message('tt100','tt101')).run()).meta.changes).toBe(1);
	const rows=await db.prepare('SELECT load_run_id,imdb_id FROM imdb_ratings_staging_by_run ORDER BY load_run_id,imdb_id').all();
	expect(rows.results).toHaveLength(7);
	for(const id of ['selected','previous','active'])expect(rows.results).toContainEqual({load_run_id:id,imdb_id:'tt1005'});
	expect((await prepareMovieListImdbCleanup(e,message('tt100','tt101')).run()).meta.changes).toBe(0);
});
it('covers malformed identifiers through the open-ended first and last ranges',async()=>{
	expect((await prepareMovieListImdbCleanup(e,message(null,'tt001')).run()).meta.changes).toBe(1);
	expect((await prepareMovieListImdbCleanup(e,message('tt999',null)).run()).meta.changes).toBe(1);
});
it('uses both snapshot and ID bounds in the actual SQLite plan',async()=>{
	let sql='';let bindings: unknown[]=[];
	const capture={DB:{prepare(text:string){sql=text;return {bind(...values:unknown[]){bindings=values;}};}}} as unknown as Env;
	prepareMovieListImdbCleanup(capture,message('tt100','tt101'));
	const plan=await db.prepare('EXPLAIN QUERY PLAN '+sql).bind(...bindings).all<{detail:string}>();
	expect(plan.results.map(r=>r.detail).join('\n')).toContain('load_run_id=? AND imdb_id>? AND imdb_id<?');
});

it("counts obsolete imports separately and reconciles after cleanup", async () => {
	const options = { tableName: "imdb_ratings_staging_by_run" as const, activeJobName: "imdb-ratings",
		selectedRunId: "selected", previousAppliedRunId: "previous" };
	expect(await getOldStagingRowCount(e, options)).toBe(5);
	await prepareMovieListImdbCleanup(e, message(null, null)).run();
	expect(await getOldStagingRowCount(e, options)).toBe(0);
});
