import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

// JSON is a YAML subset; Obsidian supplies YAML parsing at runtime.
const host = `
export const normalizePath = path => path.replace(/\\\\/g, '/').replace(/\\/+/g, '/').replace(/^\\/|\\/$/g, '');
export const parseYaml = text => text.trim() ? JSON.parse(text) : undefined;
export const stringifyYaml = value => JSON.stringify(value, null, 2) + '\\n';
export function getFrontMatterInfo(content) {
 const match = /^---\\r?\\n([\\s\\S]*?)^---(?:\\r?\\n|$)/m.exec(content);
 return match && match.index === 0 ? { exists:true, frontmatter:match[1], contentStart:match[0].length } : { exists:false, frontmatter:'', contentStart:0 };
}
export class TFile { constructor(path) { this.path = path; } }
export class TFolder { constructor(path) { this.path = path; } }
export class MarkdownView {}
export class Modal {}
export class Component {}
export class PluginSettingTab {}
export class Setting {}
export class Notice {}
`;
const built = await build({
	stdin: { contents: `export * from './src/power-map/model'; export * from './src/power-map/markdown'; export * from './src/power-map/store'; export * from './src/power-map/colors'; export * from './src/settings'; export * from 'obsidian';`, resolveDir: process.cwd() },
	bundle: true, write: false, format: 'esm', platform: 'node',
	plugins: [{ name: 'map-host', setup(builder) {
		builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'host' }));
		builder.onLoad({ filter: /.*/, namespace: 'host' }, () => ({ contents: host, loader: 'js' }));
	} }],
});
const api = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);
const note = (data, body = '# Egne noter\nBevar min tekst\n') => `---\n${JSON.stringify(data)}\n---\n${body}`;
const event = (id = 'one') => ({ id, title: 'Møde', time: '09:30' });

function environment() {
	const files = new Map(), contents = new Map(), leaves = [];
	const app = { workspace: { getLeavesOfType: () => leaves }, vault: {
		getAbstractFileByPath: path => files.get(path),
		read: async file => contents.get(file.path),
		createFolder: async path => { files.set(path, new api.TFolder(path)); },
		create: async (path, text) => { if (files.has(path)) throw new Error('Exists'); const file = new api.TFile(path); files.set(path, file); contents.set(path, text); return file; },
		process: async (file, change) => { await Promise.resolve(); contents.set(file.path, change(contents.get(file.path))); },
	} };
	app.fileManager = { renameFile: async (file, path) => {
		if (files.has(path)) throw new Error('Exists');
		const text = contents.get(file.path); files.delete(file.path); contents.delete(file.path);
		file.path = path; files.set(path, file); contents.set(path, text);
	} };
	const store = new api.PowerMapStore(app, 'PowerYou');
	function seed(month, data) { const file = new api.TFile(store.path(month)); files.set(file.path, file); contents.set(file.path, note(data)); return file; }
	return { store, files, contents, leaves, seed };
}

test('calendar ranges and months handle leap days, backwards selection and year changes', () => {
	assert.equal(api.monthDates('2024-02-01').length, 29);
	assert.equal(api.monthDates('2026-02-01').length, 28);
	assert.deepEqual(api.dateRange('2026-12-31', '2027-01-02'), ['2026-12-31', '2027-01-01', '2027-01-02']);
	assert.deepEqual(api.dateRange('2027-01-02', '2026-12-31'), ['2026-12-31', '2027-01-01', '2027-01-02']);
	assert.deepEqual(api.dateRange('2026-03-28', '2026-03-30'), ['2026-03-28', '2026-03-29', '2026-03-30']);
	assert.equal(api.shiftMonth('2026-12-15', 1), '2027-01-01');
	assert.equal(api.shiftMonth('2027-01-15', -1), '2026-12-01');
	assert.throws(() => api.dateRange('2026-01-01', '2028-01-01'));
});

test('invalid calendar data fails instead of dropping entries; optional times sort last', () => {
	for (const value of [null, [], { title: '', color: '<script>', events: [] }, { title: '', color: 'blue', events: [{ ...event(), time: '25:00' }] }, { title: '', color: 'blue', events: [event(), event()] }]) assert.throws(() => api.parseDay(value));
	assert.throws(() => api.parseMonth({ version: 2, days: {} }, '2026-11'));
	assert.throws(() => api.parseMonth({ version: 1, days: { '2026-12-01': api.emptyDay() } }, '2026-11'));
	assert.deepEqual(api.sortedEvents([{ ...event('a'), time: '' }, { ...event('b'), time: '15:00' }, event('c')]).map(item => item.id), ['c', 'b', 'a']);
});

test('browsing creates no files; bulk marking spans months and preserves individual appointments', async () => {
	const { store, files, seed, contents } = environment();
	assert.deepEqual(await store.read('2026-11'), api.emptyMonth());
	assert.equal(files.size, 0);
	const file = seed('2026-11', { tags: ['personligt'], 'power-map': { version: 1, extra: 42, days: { '2026-11-30': { title: 'Før', color: 'blue', events: [event()], custom: 'bevar' } } } });
	await store.saveHighlights(['2026-11-30', '2026-12-01'], { color: 'green', title: 'Ferie' });
	assert.deepEqual((await store.read('2026-11')).days['2026-11-30'], { title: 'Ferie', color: 'green', events: [event()], custom: 'bevar' });
	assert.equal((await store.read('2026-12')).days['2026-12-01'].title, 'Ferie');
	assert.equal((await store.read('2026-11')).extra, 42);
	assert.ok(contents.get(file.path).endsWith('# Egne noter\nBevar min tekst\n'));
	assert.ok(contents.get(file.path).includes('personligt'));
	await store.saveHighlights(['2026-11-30'], { color: 'none', title: '' });
	assert.deepEqual((await store.read('2026-11')).days['2026-11-30'].events, [event()]);
	assert.equal([...files.keys()].some(path => path.includes('/Journal/')), false);
});

test('concurrent edits detect stale drafts and preserve changes on different dates', async () => {
	const { store } = environment();
	const original = api.emptyDay();
	const results = await Promise.allSettled([
		store.saveDay('2026-11-01', { ...original, title: 'Første' }, original),
		store.saveDay('2026-11-01', { ...original, title: 'Anden' }, original),
	]);
	assert.equal(results[0].status, 'fulfilled');
	assert.equal(results[1].status, 'rejected');
	assert.equal((await store.read('2026-11')).days['2026-11-01'].title, 'Første');
	await Promise.all([
		store.saveHighlights(['2026-11-01'], { color: 'red' }),
		store.saveHighlights(['2026-11-02'], { title: 'Anden dag' }),
	]);
	assert.equal((await store.read('2026-11')).days['2026-11-01'].title, 'Første');
	assert.equal((await store.read('2026-11')).days['2026-11-02'].title, 'Anden dag');
});

test('malformed later months prevent any writes in a batch; the queue recovers', async () => {
	const { store, seed, contents } = environment();
	const first = seed('2026-11', { 'power-map': api.emptyMonth() });
	const broken = seed('2026-12', { 'power-map': { version: 2, days: {} } });
	const before = contents.get(first.path);
	await assert.rejects(store.saveHighlights(['2026-11-30', '2026-12-01'], { color: 'red' }));
	assert.equal(contents.get(first.path), before);
	contents.set(broken.path, '# Rettet note\n');
	await store.saveHighlights(['2026-11-30', '2026-12-01'], { color: 'red' });
	assert.equal((await store.read('2026-12')).days['2026-12-01'].color, 'red');
	for (const malformed of ['---\nunfinished', '---\n[]\n---\n', '---\nnull\n---\n']) assert.throws(() => api.readMonth(malformed, '2026-11'));
});

test('an open month editor keeps unsaved text and only changes frontmatter', async () => {
	const { store, seed, contents, leaves } = environment();
	const file = seed('2026-11', { 'power-map': api.emptyMonth() });
	const disk = contents.get(file.path);
	let text = '# Min tekst, som endnu ikke er gemt\n';
	const view = new api.MarkdownView();
	view.file = file; view.getMode = () => 'source';
	view.editor = {
		getValue: () => text,
		offsetToPos: offset => offset,
		replaceRange: (prefix, _start, end) => { text = prefix + text.slice(end); },
	};
	leaves.push({ view });
	await store.saveHighlights(['2026-11-01'], { title: 'En vigtig dag' });
	assert.ok(text.endsWith('# Min tekst, som endnu ikke er gemt\n'));
	assert.equal(contents.get(file.path), disk);
	assert.equal((await store.read('2026-11')).days['2026-11-01'].title, 'En vigtig dag');
});


test('journal and map defaults share a root and old folder settings migrate safely', () => {
	assert.equal(api.loadSettings(undefined).rootFolder, 'PowerYou');
	assert.equal(api.loadSettings({ journalFolder: 'PowerYou/Journal' }).rootFolder, 'PowerYou');
	assert.equal(api.loadSettings({ journalFolder: 'Min boks/Journal' }).rootFolder, 'Min boks');
	assert.equal(api.loadSettings({ journalFolder: 'Dagbøger' }).rootFolder, 'Dagbøger');
	assert.equal(api.loadSettings({ rootFolder: 'Egne noter', journalFolder: 'PowerYou/Journal' }).rootFolder, 'Egne noter');
	const { store } = environment();
	assert.equal(store.path('2026-11'), 'PowerYou/2026/november/Power Map.md');
	assert.equal(store.isMapPath('PowerYou/2026/november/Power Map.md'), true);
	assert.equal(store.isMapPath('PowerYou/Power Map/2026/november.md'), true);
	assert.equal(store.isMapPath('PowerYou/2026/november/01. november - søndag.md'), false);
});

test('opening a legacy calendar moves it intact into the shared month folder without creating empty months', async () => {
	const { store, files, contents } = environment();
	await store.openMonth('2026-12');
	assert.equal(files.size, 0);
	const old = 'PowerYou/Power Map/2026/november.md';
	const file = new api.TFile(old);
	const text = note({ 'power-map': { version: 1, days: { '2026-11-01': { ...api.emptyDay(), color: 'green', title: 'Ferie' } } }, tags: ['egen'] });
	files.set(old, file); contents.set(old, text);
	const data = await store.openMonth('2026-11');
	assert.equal(data.days['2026-11-01'].title, 'Ferie');
	assert.equal(file.path, store.path('2026-11'));
	assert.equal(contents.get(file.path), text);
	assert.equal(files.has(old), false);
	// A duplicate legacy file must never replace the canonical map.
	files.set(old, new api.TFile(old)); contents.set(old, '# En anden fil');
	await store.openMonth('2026-11');
	assert.equal(contents.get(file.path), text);
	assert.equal(contents.get(old), '# En anden fil');
});

test('custom palette names and colors round-trip, hidden categories retain day identities', () => {
	const colors = api.parseColors([
		{ id: 'green', name: 'Ferie / fri', hex: '#005500', hidden: true },
		{ id: 'mit-projekt', name: 'Mit projekt', hex: '#AABBCC', hidden: false },
	]);
	assert.equal(colors[1].hex, '#aabbcc');
	assert.equal(api.loadSettings({ rootFolder: 'PowerYou', mapColors: colors }).mapColors[0].name, 'Ferie / fri');
	assert.equal(api.parseDay({ ...api.emptyDay(), color: 'mit-projekt' }).color, 'mit-projekt');
	assert.equal(api.parseDay({ ...api.emptyDay(), color: 'green' }).color, colors[0].id);
	assert.equal(api.textColor('#000000'), '#ffffff');
	assert.equal(api.textColor('#ffffff'), '#000000');
	for (const item of [
		{ id: 'none', name: 'Navn', hex: '#aabbcc', hidden: false },
		{ id: 'a', name: '', hex: '#aabbcc', hidden: false },
		{ id: 'a', name: 'Navn', hex: 'red; background: url(bad)', hidden: false },
		{ id: 'a b', name: 'Navn', hex: '#aabbcc', hidden: false },
	]) assert.throws(() => api.parseColors([item]));
	assert.throws(() => api.parseColors([colors[0], colors[0]]));
});
