import { afterEach, expect, it, vi } from "vitest";
import { updateMovieListImdbDifferenceChunk } from "../src/imports/movieListBuild";
import type { Env } from "../src/shared/types";
import type { ImportJobRunRow } from "../src/jobs/importJobRuns";
const source={mode:'run-separated' as const,run:{job_run_id:'selected'} as ImportJobRunRow};
const overload=new Error('D1_ERROR: D1 DB is overloaded');
afterEach(()=>vi.useRealTimers());
function fixture(remaining: number[]) {
	const first=vi.fn();for(const n of remaining)first.mockResolvedValueOnce({candidateRows:n});
	const run=vi.fn();
	const env={DB:{prepare:()=>({bind(){return this;},first,run})}} as unknown as Env;
	return {env,first,run};
}
it('reconciles already-applied rows before retrying the remainder',async()=>{
	vi.useFakeTimers();const q=fixture([3,1]);q.run.mockRejectedValueOnce(overload).mockResolvedValueOnce({meta:{changes:1}});
	const result=updateMovieListImdbDifferenceChunk(q.env,source,0,100);
	await vi.runAllTimersAsync();expect(await result).toBe(3);expect(q.run).toHaveBeenCalledTimes(2);
});
it('does not replay a write that committed before its error response',async()=>{
	vi.useFakeTimers();const q=fixture([3,0]);q.run.mockRejectedValueOnce(overload);
	const result=updateMovieListImdbDifferenceChunk(q.env,source,0,100);
	await vi.runAllTimersAsync();expect(await result).toBe(3);expect(q.run).toHaveBeenCalledOnce();
});
it('stops after three unsuccessful writes and preserves the error',async()=>{
	vi.useFakeTimers();const q=fixture([3,3,3]);q.run.mockRejectedValue(overload);
	const checked=expect(updateMovieListImdbDifferenceChunk(q.env,source,0,100)).rejects.toBe(overload);
	await vi.runAllTimersAsync();await checked;expect(q.run).toHaveBeenCalledTimes(3);
});
it('does not retry unrelated write errors',async()=>{
	const q=fixture([3]);const error=new Error('invalid SQL');q.run.mockRejectedValue(error);
	await expect(updateMovieListImdbDifferenceChunk(q.env,source,0,100)).rejects.toBe(error);expect(q.run).toHaveBeenCalledOnce();
});
