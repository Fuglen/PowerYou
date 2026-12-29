// Run only on the isolated Docker network created by containers.sh.
import assert from 'node:assert/strict';

const { ADMIN_PASSWORD, SYNC_PASSWORD, DATABASE } = process.env;
async function get(path, user, password) {
	const response = await fetch('http://pip-couchdb:5984/' + path, {
		headers: { Authorization: 'Basic ' + Buffer.from(user + ':' + password).toString('base64') },
		redirect: 'error',
		signal: AbortSignal.timeout(10000),
	});
	assert.equal(response.status, 200, 'GET /' + path + ' as ' + user);
	return response.json();
}

// Check what CouchDB actually loaded, including the LiveSync guide's nine settings.
const expected = {
	'couchdb/single_node': 'true',
	'chttpd/require_valid_user': 'true',
	'chttpd_auth/require_valid_user': 'true',
	'httpd/WWW-Authenticate': 'Basic realm="couchdb"',
	'httpd/enable_cors': 'true',
	'chttpd/enable_cors': 'true',
	'chttpd/max_http_request_size': '4294967296',
	'couchdb/max_document_size': '50000000',
	'cors/credentials': 'true',
	'cors/origins': 'app://obsidian.md,capacitor://localhost,http://localhost',
};
for (const [key, value] of Object.entries(expected)) {
	assert.equal(await get('_node/_local/_config/' + key, 'admin', ADMIN_PASSWORD), value, key);
}

const { userCtx } = await get('_session', 'pip', SYNC_PASSWORD);
assert.equal(userCtx.name, 'pip');
assert.ok(!userCtx.roles.includes('_admin'));
const db = await get(DATABASE, 'pip', SYNC_PASSWORD);
assert.equal(db.db_name, DATABASE);
assert.ok(!db.props?.partitioned);
const changes = await get(DATABASE + '/_changes?limit=1', 'pip', SYNC_PASSWORD);
assert.ok(Array.isArray(changes.results));
console.log('CouchDB settings and non-admin LiveSync access OK');
