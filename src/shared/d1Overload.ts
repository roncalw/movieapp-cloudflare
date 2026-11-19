const D1_RECOVERY_DELAY_MS = 15_000;

export async function waitAfterD1Overload(error: unknown): Promise<boolean> {
	if (!(error instanceof Error) || !error.message.includes("D1 DB is overloaded")) {
		return false;
	}
	// D1 reports overload within a ten-second resource window. Waiting longer
	// than that avoids spending every retry while the same pressure persists.
	await new Promise(resolve => setTimeout(resolve, D1_RECOVERY_DELAY_MS));
	return true;
}

/** Retry reads only: repeating a write could apply the same change twice. */
export async function readWithD1OverloadRetry<T>(read: () => Promise<T>): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await read();
		} catch (error) {
			if (attempt >= 2 || !(await waitAfterD1Overload(error))) throw error;
		}
	}
}
