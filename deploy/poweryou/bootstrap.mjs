// One database and one non-admin LiveSync account on a dedicated CouchDB.
const { ADMIN_PASSWORD, SYNC_PASSWORD, DATABASE, FOLDER } = process.env;
if (!ADMIN_PASSWORD || !SYNC_PASSWORD || !/^[a-z][a-z0-9-]+$/.test(DATABASE)) throw Error('Invalid settings');
const url = 'http://poweryou-couchdb:5984';
const user = 'poweryou';
async function couch(path, data, account = 'admin', password = ADMIN_PASSWORD) {
	const res = await fetch(url + '/' + path, {
		method: data === undefined ? 'GET' : 'PUT',
		headers: { Authorization: 'Basic ' + Buffer.from(account + ':' + password).toString('base64'), 'Content-Type': 'application/json' },
		body: data === undefined ? undefined : JSON.stringify(data),
		signal: AbortSignal.timeout(10000), redirect: 'error',
	});
	if ([404, 412, 409].includes(res.status)) return res.status;
	if (!res.ok) throw Error('CouchDB HTTP ' + res.status);
	return res.status;
}
const users = '_users/org.couchdb.user:' + user;
if (await couch(users) === 404) await couch(users, { name: user, password: SYNC_PASSWORD, roles: [], type: 'user' });
if (await couch(DATABASE) === 404) {
	if (await couch(DATABASE, {}) !== 201) throw Error('Database creation failed');
	if (await couch(DATABASE + '/_security', { admins: { names: [], roles: ['_admin'] }, members: { names: [user], roles: [] } }) !== 200) throw Error('Permissions failed');
}
if (await couch(DATABASE, undefined, user, SYNC_PASSWORD) !== 200) throw Error('Database unavailable');
const { mkdirSync } = await import('node:fs');
mkdirSync('/vault/' + FOLDER, { recursive: true });
