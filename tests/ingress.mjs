// Render the same chart and values as Argo CD. No cluster or credentials required.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse, parseAllDocuments } from 'yaml';

const app = parse(readFileSync('deploy/argocd.yaml', 'utf8'));
const { source, destination } = app.spec;
const values = source.helm.valueFiles.flatMap(file => ['-f', source.path + '/' + file]);

function render(...args) {
	const yaml = execFileSync('helm', ['template', app.metadata.name, source.path, '-n', destination.namespace, ...args], { stdio: 'pipe' });
	const docs = parseAllDocuments(yaml.toString()).map(doc => {
		assert.deepEqual(doc.errors, []);
		return doc.toJS();
	});
	return (kind, name) => docs.find(doc => doc.kind === kind && (!name || doc.metadata.name === name));
}

const internal = render();
assert.equal(internal('Ingress'), undefined);
const local = { podSelector: { matchLabels: { app: 'pip-mcp' } } };
for (const name of ['pip-mcp', 'pip-couchdb', 'pip-ollama']) {
	assert.deepEqual(internal('NetworkPolicy', name).spec.ingress[0].from, [local]);
}

const deployed = render(...values);

// Switching local replicas must move the entire mirror and its history together.
function checkReplica(chart, database, replica, initialFetch = false) {
	const pod = chart('Deployment', 'pip-mcp').spec.template.spec;
	const mount = (container, path) => container.volumeMounts.find(m => m.mountPath === path).subPath;
	const cli = pod.containers.find(c => c.name === 'livesync');
	assert.equal(chart('ConfigMap', 'pip-init').data['livesync.mjs'].trim(), readFileSync('deploy/pip/livesync.mjs', 'utf8').trim());
	assert.equal(cli.env.find(e => e.name === 'DATABASE').value, database);
	assert.equal(mount(cli, '/data'), 'sync-' + replica);
	assert.equal(mount(cli, '/vault'), 'vault-' + replica);
	assert.equal(mount(pod.initContainers.find(c => c.name === 'bootstrap'), '/vault'), 'vault-' + replica);
	assert.equal(mount(pod.containers.find(c => c.name === 'mcp'), '/notes'), 'vault-' + replica + '/pip');
	assert.doesNotMatch(cli.args.join(' '), /fetch|--force/);
	assert.deepEqual(pod.initContainers.map(c => c.name), initialFetch ? ['bootstrap', 'livesync-fetch'] : ['bootstrap']);
	if (initialFetch) {
		const init = pod.initContainers[1];
		assert.match(init.args.join(' '), /livesync\.mjs fetch/);
		assert.equal(init.image, cli.image);
		assert.deepEqual(init.env, cli.env);
		assert.deepEqual(init.volumeMounts, cli.volumeMounts);
	}
}
checkReplica(internal, 'pip-test', 'pip-test');
checkReplica(render('--set', 'sync.replicaId=v2'), 'pip-test', 'pip-test.v2');
checkReplica(deployed, 'pip-test', 'pip-test.v3', true);
assert.throws(() => render('--set', 'sync.initialFetch=true'), /requires a new sync.replicaId/);

const { spec, metadata } = deployed('Ingress', 'pip');
assert.equal(spec.ingressClassName, 'traefik');
assert.equal(metadata.annotations['traefik.ingress.kubernetes.io/router.tls'], 'true');
assert.equal(metadata.annotations['cert-manager.io/cluster-issuer'], 'cloudflare-fuglen-clusterissuer');
assert.equal(metadata.annotations['cert-manager.io/issuer'], undefined);
assert.deepEqual(spec.tls, [
	{ hosts: ['sync.fuglen.tv'], secretName: 'pip-sync-tls' },
	{ hosts: ['mcp.fuglen.tv'], secretName: 'pip-mcp-tls' },
]);
assert.equal(spec.defaultBackend, undefined);
assert.deepEqual(spec.rules.map(rule => rule.host), ['sync.fuglen.tv', 'mcp.fuglen.tv']);
const [sync, mcp] = spec.rules;
const paths = rule => rule.http.paths.map(p => [p.path, p.pathType]);
assert.deepEqual(paths(sync), [['/', 'Exact'], ['/_session', 'Exact'], ['/pip-test', 'Exact'], ['/pip-test/', 'Prefix']]);
assert.deepEqual(paths(mcp), [['/mcp', 'Exact']]);
for (const [rule, name, port] of [[sync, 'pip-couchdb', 5984], [mcp, 'pip-mcp', 3000]]) {
	const service = deployed('Service', name).spec;
	assert.equal(service.type ?? 'ClusterIP', 'ClusterIP');
	for (const { backend } of rule.http.paths) {
		assert.equal(backend.service.name, name);
		assert.equal(service.ports.find(p => p.name === backend.service.port.name).port, port);
	}
	const policy = deployed('NetworkPolicy', name).spec;
	assert.deepEqual(policy.ingress[0].from, [local, {
		namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'traefik' } },
		podSelector: { matchLabels: { 'app.kubernetes.io/name': 'traefik' } },
	}]);
}
assert.deepEqual(deployed('NetworkPolicy', 'pip-ollama'), internal('NetworkPolicy', 'pip-ollama'));

const custom = render(...values, '--set', 'couchdb.database=notes,ingress.controller.namespace=edge');
checkReplica(custom, 'notes', 'notes.v3', true);
assert.deepEqual(paths(custom('Ingress').spec.rules[0]).slice(2), [['/notes', 'Exact'], ['/notes/', 'Prefix']]);
assert.equal(custom('NetworkPolicy', 'pip-mcp').spec.ingress[0].from[1].namespaceSelector.matchLabels['kubernetes.io/metadata.name'], 'edge');
console.log('Verified private defaults, LiveSync replicas, HTTPS routes, service ports and ingress policies');
