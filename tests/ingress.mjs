// Render the same chart and values as Argo CD. No cluster or credentials required.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse, parseAllDocuments } from 'yaml';

const app = parse(readFileSync('deploy/argocd.yaml', 'utf8'));
const { source, destination } = app.spec;
const values = source.helm.valueFiles.flatMap(file => ['-f', source.path + '/' + file]);

function render(...args) {
	const yaml = execFileSync('helm', ['template', app.metadata.name, source.path, '-n', destination.namespace, ...args]);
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
assert.deepEqual(paths(custom('Ingress').spec.rules[0]).slice(2), [['/notes', 'Exact'], ['/notes/', 'Prefix']]);
assert.equal(custom('NetworkPolicy', 'pip-mcp').spec.ingress[0].from[1].namespaceSelector.matchLabels['kubernetes.io/metadata.name'], 'edge');
console.log('Verified private defaults, HTTPS routes, service ports and ingress policies');
