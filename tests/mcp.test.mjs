import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const { outputFiles } = buildSync({
	entryPoints: ['packages/mcp-server/server.ts'], platform: 'node', bundle: true, packages: 'external', write: false,
});
const mod = {};
new Function('module', 'require', outputFiles[0].text)(mod, createRequire(import.meta.url));
const token = 'a'.repeat(48);
const headers = { Authorization: 'Bearer ' + token };
async function listen(t, server) {
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	t.after(() => server.close());
	return 'http://127.0.0.1:' + server.address().port;
}
async function fixture(t, options) {
	const root = mkdtempSync(join(tmpdir(), 'pip-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const url = await listen(t, mod.exports.createPipServer({ root, token, ...options }));
	const client = new Client({ name: 'test', version: '1' });
	await client.connect(new StreamableHTTPClientTransport(new URL(url + '/mcp'), { requestInit: { headers } }));
	t.after(() => client.close());
	const call = (name, args) => client.callTool({ name, arguments: args });
	async function run(name, args) {
		const result = await call(name, args);
		assert.ok(!result.isError, result.content[0].text);
		return JSON.parse(result.content[0].text);
	}
	return { root, url, client, call, run };
}
test('MCP defaults to read-only, rejects missing auth and browser origins and limits briefing context', async t => {
	let request;
	const ollama = await listen(t, createServer(async (req, res) => {
		let body = '';
		for await (const chunk of req) body += chunk;
		request = JSON.parse(body);
		res.end(JSON.stringify({message: { content: JSON.stringify({briefing: 'Godmorgen.'}) }}));
	}));
	const { url, root, client, run } = await fixture(t, { ollama, model: 'test' });
	assert.equal(client.getServerVersion().name, 'pip');
	assert.equal((await fetch(url + '/mcp')).status, 401);
	assert.equal((await fetch(url + '/briefing', { method: 'POST' })).status, 401);
	assert.equal((await fetch(url + '/mcp', { headers: {...headers, Origin: 'https://other.invalid'} })).status, 403);
	assert.deepEqual((await client.listTools()).tools.map(t => t.name).sort(), ['get_daily_overview', 'get_tasks']);
	assert.deepEqual(await run('get_tasks', {}), []);
	const { date } = await run('get_daily_overview', {});
	const tasks = [
		{ id: 'internal-id', start: date, title: 'Ring', repeat: 'once', completed: [], time: '10:00' },
		{ id: 'other-id', start: date, title: 'Allerede gjort', repeat: 'once', completed: [date], time: '' },
	];
	writeFileSync(join(root, 'Huskeliste.md'), '---\npip-tasks: ' + JSON.stringify({version: 1, tasks}) + '\n---\n# Private notes');
	const response = await fetch(url + '/briefing', { method: 'POST', headers });
	assert.equal(await response.text(), 'Godmorgen. Hvad er du taknemmelig for i dag?');
	assert.equal(request.model, 'test');
	assert.match(request.messages[1].content, /Ring/);
	assert.doesNotMatch(JSON.stringify(request), /Private notes|internal-id|Allerede gjort|reflections|mood/);
});
test('MCP roundtrip with real files and SDK covers planned and undated tasks, mood and reflections', async t => {
	const { root, run, call } = await fixture(t, { writable: true });
	const date = '2026-12-28';
	const taskFile = join(root, 'Huskeliste.md');
	writeFileSync(taskFile, '---\r\nextra: hej\r\n---\r\n# Mine noter\r\n');
	const { id } = await run('create_task', { title: 'Ring', project: 'job' });
	assert.match(readFileSync(taskFile, 'utf8'), /^pip-tasks:/m);
	// Date-like strings must also survive YAML readers that infer timestamps.
	await run('create_task', { title: 'Planlæg', date });
	assert.match(readFileSync(taskFile, 'utf8'), /start: "2026-12-28"/);
	assert.equal((await run('get_tasks', {undated:true}))[0].id, id);
	assert.ok((await call('complete_task', {id, date})).isError);
	await run('complete_task', {id});
	assert.equal((await run('get_tasks', {})).length, 1);
	assert.match(readFileSync(taskFile, 'utf8'), /extra: hej[\s\S]*\r\n---\r\n# Mine noter\r\n$/);
	for (const text of ['Kaffe', 'Kaffe', 'Ro', 'Søvn']) await run('add_reflection', {date,section:'gratitude',text});
	assert.ok((await call('add_reflection',{date,section:'gratitude',text:'Fjerde'})).isError);
	await run('set_morning_mood', {date, mood:0});
	assert.ok((await call('set_morning_mood',{date,mood:90})).isError);
	const result = await run('get_daily_overview',{date});
	assert.equal(result.reflections.gratitude,3);
	assert.equal(result.mood,0);
	assert.equal(result.tasks[0].title,'Planlæg');
	assert.ok((await call('get_daily_overview',{date:'../../secret'})).isError);
	assert.ok((await call('create_task',{title:'x',path:'x'})).isError);
	assert.ok((await call('add_reflection',{date,text:'a\nb',section:'wins'})).isError);
});
test('damaged YAML and symlinks are left alone', async t => {
	const { root, call } = await fixture(t, { writable: true });
	const broken = '---\ninvalid: [\n---\n';
	writeFileSync(join(root, 'Huskeliste.md'), broken);
	assert.ok((await call('create_task',{title:'A'})).isError);
	assert.equal(readFileSync(join(root, 'Huskeliste.md'),'utf8'), broken);
	symlinkSync(root, join(root, '2026'));
	assert.ok((await call('set_morning_mood',{date:'2026-01-01',mood:80})).isError);
});
test('daily overview joins calendar, repeat rules and journal without exposing free text', async t => {
	const { root, run, call } = await fixture(t, { writable: true });
	const date = '2026-12-28';
	await run('add_reflection', { date, section: 'gratitude', text: 'Min private tekst' });
	const month = join(root, '2026/december');
	const journal = join(month, '28. december - mandag.md');
	const current = readFileSync(journal, 'utf8');
	assert.ok(current.startsWith('```pip-day\n'));
	const body = current.replace('pip-day', 'power-you-day') + 'Egne noter';
	writeFileSync(journal, body);
	await run('add_reflection', { date, section: 'wins', text: 'En god dag' });
	assert.ok(readFileSync(journal, 'utf8').startsWith('```power-you-day\n'));
	assert.ok(readFileSync(journal, 'utf8').endsWith('Egne noter'));
	const note = data => '---\n' + JSON.stringify(data) + '\n---\n';
	writeFileSync(join(month, 'Power Map.md'), note({ 'power-map': { version: 1, days: {
		[date]: { title: 'Læs', color: 'none', events: [{ title: 'Møde', id: 'm', time: '10:00' }] },
	} } }));
	writeFileSync(join(root, 'Huskeliste.md'), note({ 'power-you-tasks': { version: 1, tasks: [
		{ id: 'serie', title: 'Læs', time: '', start: date, repeat: 'daily', completed: [] },
	] } }));
	await run('complete_task', { date, id: 'serie' });
	const stored = readFileSync(join(root, 'Huskeliste.md'), 'utf8');
	assert.match(stored, /^power-you-tasks:/m);
	assert.doesNotMatch(stored, /^pip-tasks:/m);
	const overview = await run('get_daily_overview', { date });
	assert.equal(overview.focus, 'Læs');
	assert.equal(overview.appointments[0].title, 'Møde');
	assert.ok(overview.tasks[0].done);
	assert.equal(overview.reflections.gratitude, 1);
	assert.ok(!JSON.stringify(overview).includes('Min private tekst'));
	assert.equal((await run('get_tasks', { date: '2026-12-29' }))[0].id, 'serie');
	writeFileSync(journal, body + '\n' + body);
	assert.ok((await call('add_reflection', { date, section: 'wins', text: 'X' })).isError);
	assert.equal(readFileSync(journal, 'utf8'), body + '\n' + body);
});
