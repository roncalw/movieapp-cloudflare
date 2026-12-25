import { getImportJobRunById, updateImportJobRunProgress } from "../jobs/importJobRuns";
import { readWithD1OverloadRetry, waitAfterD1Overload } from "../shared/d1Overload";
import type { Env } from "../shared/types";

// The build has one writer before queue handoff. These counts are absolute,
// so saving the same checkpoint twice cannot double the reported work.
// Never replay an increment or reopen a run that ended while D1 recovered.
export async function saveMovieListProgress(
	env: Env,
	jobRunId: string,
	stats: Parameters<typeof updateImportJobRunProgress>[2],
) {
	for (let attempt = 0; ; attempt++) {
		try {
			await updateImportJobRunProgress(env, jobRunId, stats);
			return;
		} catch (error) {
			if (attempt >= 2 || !(await waitAfterD1Overload(error))) throw error;
			const run = await readWithD1OverloadRetry(() => getImportJobRunById(env, jobRunId));
			if (run?.status !== "running") throw error;
			if (run.result_json === JSON.stringify(stats.result) &&
				run.processed_count === stats.processed && run.selected_count === stats.selected) return;
		}
	}
}
