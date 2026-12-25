import { getPlatformProxy, unstable_readConfig as readConfig } from 'wrangler';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { clearInterruptedCheck, copyPopularity, storageState, switchPopularity } from './popularityStorage.mjs';

const [action, scope, confirmation, extra] = process.argv.slice(2);
const remote = scope === '--remote';
if (!['status', 'copy', 'switch', 'rollback', 'clear-check'].includes(action) ||
	(!remote && scope !== '--local') || extra || (remote && confirmation !== 'movieapp-db')) {
	throw Error('Usage: node scripts/migratePopularity.mjs status|copy|switch|rollback|clear-check --local OR --remote movieapp-db');
}
const config = readConfig({ config: 'wrangler.jsonc' });
const binding = config.d1_databases.find(entry => entry.binding === 'DB');
if (binding?.database_name !== 'movieapp-db' || !binding.database_id) throw Error('Unexpected D1 binding');
const folder = await mkdtemp(join(tmpdir(), 'movieapp-migration-'));
const configPath = join(folder, 'wrangler.json');
let proxy;
try {
	// Isolate this maintenance process from the app's queues and scheduled handlers.
	await writeFile(configPath, JSON.stringify({
		name: config.name, compatibility_date: config.compatibility_date,
		account_id: config.account_id, d1_databases: [{ ...binding, remote }]
	}));
	proxy = await getPlatformProxy({ configPath, remoteBindings: remote,
		persist: remote ? false : { path: join(process.cwd(), '.wrangler/state/v3') } });
	const db = proxy.env.DB;
	console.log(scope, binding.database_name, binding.database_id, await storageState(db));
	const progress = async (rows, source = 'copy') => {
		if (rows % 100000 === 0) console.log(source, rows);
		if (remote) await pause(150);
	};
	if (action === 'copy') console.log('New rows copied', await copyPopularity(db, { progress }));
	if (action === 'switch' || action === 'rollback') {
		console.log('Verified rows', await switchPopularity(db, action, { progress }));
	}
	if (action === 'clear-check') await clearInterruptedCheck(db);
	console.log('State', await storageState(db));
} finally {
	await proxy?.dispose();
	await unlink(configPath);
	await rmdir(folder);
}
