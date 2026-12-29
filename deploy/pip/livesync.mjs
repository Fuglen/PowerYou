import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const { DATABASE, LIVESYNC_DB_PATH, SYNC_PASSWORD } = process.env;
const settings = '/tmp/settings.json';
const marker = LIVESYNC_DB_PATH + '/.pip-fetch.json';
const initialFetch = process.argv[2] === 'fetch';

// Persist only the database selection that LiveSync writes back after a fetch.
function selection(path) {
	const { additionalSuffixOfDatabaseName, pathNormalizationVersion } = JSON.parse(readFileSync(path, 'utf8'));
	return { additionalSuffixOfDatabaseName, pathNormalizationVersion };
}

const fetched = existsSync(marker);
writeFileSync(settings, JSON.stringify({
	couchDB_URI: 'http://pip-couchdb:5984', couchDB_USER: 'pip',
	couchDB_PASSWORD: SYNC_PASSWORD, couchDB_DBNAME: DATABASE,
	isConfigured: true, liveSync: true, lessInformationInLog: true,
	...(fetched ? selection(marker) : {}),
}), { mode: 0o600 });

if (initialFetch && fetched) {
	console.log('Initial fetch already complete. Keeping the current replica.');
} else if (initialFetch) {
	// Bootstrap may already have created an empty MCP folder.
	const occupied = readdirSync('/vault', { withFileTypes: true })
		.some(entry => !entry.isDirectory() || readdirSync('/vault/' + entry.name).length > 0);
	if (occupied || readdirSync(LIVESYNC_DB_PATH).length) {
		throw Error('Refusing to fetch over existing files. Check the replica and use a fresh sync.replicaId.');
	}
	execFileSync('livesync-cli', ['--vault', '/vault', '--settings', settings, 'fetch', '--force'], { stdio: 'inherit' });
	writeFileSync(marker + '.tmp', JSON.stringify(selection(settings)), { flag: 'wx', mode: 0o600 });
	renameSync(marker + '.tmp', marker);
}
