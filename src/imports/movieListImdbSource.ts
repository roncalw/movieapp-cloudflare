import type { ImportJobRunRow } from "../jobs/importJobRuns";

export type MovieListImdbSource = {
	run: ImportJobRunRow;
	mode: "legacy-time-window" | "run-separated";
};

export function getImdbSourceJoinSql(source: MovieListImdbSource) {
	if (source.mode === "run-separated") {
		return {
			tableName: "imdb_ratings_staging_by_run",
			predicate: "imdb.load_run_id = ?",
			bindings: [source.run.job_run_id] as unknown[],
		};
	}

	return {
		tableName: "imdb_ratings_staging",
		predicate: "imdb.imported_at >= ? AND imdb.imported_at <= ?",
		bindings: [source.run.started_at, source.run.ended_at] as unknown[],
	};
}
