import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTmdbPopularitySnapshotCounts } from "../src/imports/tmdbPopularity";
import { handleQueue } from "../src/jobs/queueHandler";
import type { Env, TmdbPopularityFinalizeQueueMessage } from "../src/shared/types";

const testEnv = env as unknown as Env;

beforeEach(async () => {
	await testEnv.DB.batch([
		testEnv.DB.prepare("CREATE TABLE movie_list_items (tmdb_id INTEGER PRIMARY KEY)"),
		testEnv.DB.prepare("CREATE TABLE tmdb_movie_popularity_staging (load_run_id TEXT, tmdb_id INTEGER, PRIMARY KEY(load_run_id, tmdb_id))"),
		testEnv.DB.prepare("INSERT INTO movie_list_items VALUES (1), (3), (5)"),
		testEnv.DB.prepare("INSERT INTO tmdb_movie_popularity_staging VALUES ('current', 1), ('current', 2), ('current', 3), ('current', 4), ('other', 5)"),
	]);
});

function waitingQueue(finalizerCheckCount = 0, status = "running") {
	const ack = vi.fn();
	const retry = vi.fn();
	const send = vi.fn().mockResolvedValue(undefined);
	const first = vi.fn().mockResolvedValue({ status, processed_count: 99 });
	const workerEnv = {
		DB: { prepare: () => ({ bind: () => ({ first }) }) },
		TMDB_POPULARITY_QUEUE: { send },
	} as unknown as Env;
	const body: TmdbPopularityFinalizeQueueMessage = {
		kind: "tmdb-popularity-finalize",
		jobRunId: "popularity-current",
		messageId: "popularity-current-finalize",
		sourceExportDate: "2026-11-15",
		expectedRows: 100,
		finalizerCheckCount,
	};
	const batch = {
		queue: "movieapp-tmdb-popularity-import-queue",
		messages: [{ body, ack, retry }],
	} as unknown as MessageBatch<never>;
	return { ack, retry, send, first, workerEnv, body, batch };
}

describe("popularity finalization under database pressure", () => {
	it("counts every source row but only matching movies, without mixing snapshots", async () => {
		expect(await getTmdbPopularitySnapshotCounts(testEnv, "current")).toEqual({ stagedRows: 4, overlapRows: 2 });
		expect(await getTmdbPopularitySnapshotCounts(testEnv, "other")).toEqual({ stagedRows: 1, overlapRows: 1 });
		expect(await getTmdbPopularitySnapshotCounts(testEnv, "missing")).toEqual({ stagedRows: 0, overlapRows: 0 });
	});

	it("schedules normal waiting separately from failed-delivery retries", async () => {
		const q = waitingQueue(10);
		await handleQueue(q.batch, q.workerEnv);
		expect(q.send).toHaveBeenCalledWith({ ...q.body, finalizerCheckCount: 11 }, { delaySeconds: 300 });
		expect(q.ack).toHaveBeenCalledOnce();
		expect(q.retry).not.toHaveBeenCalled();
	});

	it("leaves the original message unacknowledged when scheduling its next check fails", async () => {
		const q = waitingQueue();
		q.send.mockRejectedValue(new Error("queue unavailable"));
		await expect(handleQueue(q.batch, q.workerEnv)).rejects.toThrow("queue unavailable");
		expect(q.ack).not.toHaveBeenCalled();
	});

	it("does not re-enqueue a database error as an unlimited fresh attempt", async () => {
		const q = waitingQueue();
		q.first.mockRejectedValue(new Error("D1 DB is overloaded"));
		await expect(handleQueue(q.batch, q.workerEnv)).rejects.toThrow("D1 DB is overloaded");
		expect(q.send).not.toHaveBeenCalled();
		expect(q.ack).not.toHaveBeenCalled();
	});

	it("bounds normal waiting so an incomplete import cannot loop forever", async () => {
		const q = waitingQueue(24);
		await expect(handleQueue(q.batch, q.workerEnv)).rejects.toThrow("more than two hours");
		expect(q.send).not.toHaveBeenCalled();
		expect(q.ack).not.toHaveBeenCalled();
	});

	it.each(["complete", "failed", "cancelled"])("acknowledges stale finalizers for %s jobs", async status => {
		const q = waitingQueue(24, status);
		await handleQueue(q.batch, q.workerEnv);
		expect(q.send).not.toHaveBeenCalled();
		expect(q.ack).toHaveBeenCalledOnce();
	});
});
