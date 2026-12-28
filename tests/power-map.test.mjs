import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
globalThis.activeWindow = { crypto: webcrypto };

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
export class Menu {}
export function setIcon() {}
export class Component {}
export class PluginSettingTab {}
export class Setting {}
export class Notice {}
export const requireApiVersion = () => true;
export const network = { read: async () => { throw new Error('offline'); } };
export const requestUrl = options => network.read(options);
`;
const built = await build({
	stdin: { contents: `export * from './packages/obsidian-plugin/projects/graph'; export * from './packages/obsidian-plugin/projects/work'; export * from './packages/obsidian-plugin/projects/twitch'; export * from './packages/obsidian-plugin/projects/stream-plan'; export * from './packages/obsidian-plugin/projects/forgejo'; export * from './packages/core/tracking/model'; export * from './packages/obsidian-plugin/tracking/sleep'; export * from './packages/core/tasks/model'; export * from './packages/core/tasks/overview'; export * from './packages/core/power-map/model'; export * from './packages/obsidian-plugin/power-map/markdown'; export * from './packages/obsidian-plugin/power-map/store'; export * from './packages/obsidian-plugin/power-map/colors'; export * from './packages/obsidian-plugin/settings'; export * from './packages/obsidian-plugin/journal/timeline-layout'; export * from 'obsidian';`, resolveDir: process.cwd() },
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
	const store = new api.PowerMapStore(app, 'pip');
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

test('ISO week numbers follow Mondays across year boundaries and daylight saving changes', () => {
	for (const [date, week] of [
		['2020-12-28', 53], ['2021-01-01', 53], ['2021-01-04', 1],
		['2024-12-30', 1], ['2026-03-30', 14], ['2026-10-26', 44], ['0001-01-01', 1],
	]) assert.equal(api.isoWeek(date), week, date);
	assert.throws(() => api.isoWeek('2026-02-30'));
});

test('annual visions stay separate by year and project, preserve note content and reject stale drafts', async () => {
	const { store, files, contents } = environment();
	assert.deepEqual(await store.readYear('2026'), api.emptyYear());
	assert.equal(files.size, 0);
	assert.equal(store.yearPath('2026'), 'pip/2026/Power Map.md');
	assert.equal(store.isMapPath(store.yearPath('2026')), true);
	const file = new api.TFile(store.yearPath('2026'));
	files.set(file.path, file);
	contents.set(file.path, note({ tags: ['egen'], 'power-map-year': { version: 1, visions: { blue: 'Før' }, custom: 42 } }));
	const results = await Promise.allSettled([
		store.saveVision('2026', 'blue', 'Første\nvision', 'Før'),
		store.saveVision('2026', 'blue', 'Forældet', 'Før'),
		store.saveVision('2026', 'red', 'Et andet projekt', ''),
	]);
	assert.deepEqual(results.map(result => result.status), ['fulfilled', 'rejected', 'fulfilled']);
	await store.saveVision('2027', 'blue', 'Næste år', '');
	const current = await store.readYear('2026');
	assert.equal(current.visions.blue, 'Første\nvision');
	assert.equal(current.visions.red, 'Et andet projekt');
	assert.equal(current.custom, 42);
	assert.equal((await store.readYear('2027')).visions.blue, 'Næste år');
	assert.ok(contents.get(file.path).includes('egen'));
	assert.ok(contents.get(file.path).endsWith('# Egne noter\nBevar min tekst\n'));
	await store.saveVision('2026', 'blue', '', 'Første\nvision');
	assert.equal((await store.readYear('2026')).visions.blue, '');
});

test('annual vision validation and editor updates preserve existing data', async () => {
	const { store, files, contents, leaves } = environment();
	for (const year of ['0000', '../2026', '2026-01']) await assert.rejects(store.readYear(year));
	for (const [id, text] of [['none', 'vision'], ['<script>', 'vision'], ['blue', 'x'.repeat(10001)]]) {
		await assert.rejects(store.saveVision('2026', id, text, ''));
	}
	assert.equal(files.size, 0);
	const file = new api.TFile(store.yearPath('2026'));
	files.set(file.path, file);
	const broken = note({ 'power-map-year': { version: 2, visions: {} } });
	contents.set(file.path, broken);
	await assert.rejects(store.saveVision('2026', 'blue', 'Vision', ''));
	assert.equal(contents.get(file.path), broken);
	let text = '# En årlig note med ugemt tekst\n';
	const view = new api.MarkdownView();
	view.file = file; view.getMode = () => 'source';
	view.editor = {
		getValue: () => text,
		offsetToPos: offset => offset,
		replaceRange: (prefix, _start, end) => { text = prefix + text.slice(end); },
	};
	leaves.push({ view });
	await store.saveVision('2026', 'constructor', 'Mit projekt', '');
	assert.equal((await store.readYear('2026')).visions.constructor, 'Mit projekt');
	assert.ok(text.endsWith('# En årlig note med ugemt tekst\n'));
	assert.equal(contents.get(file.path), broken);
});

test('invalid calendar data fails instead of dropping entries; optional times sort last', () => {
	for (const value of [null, [], { title: '', color: '<script>', events: [] }, { title: '', color: 'blue', events: [{ ...event(), time: '25:00' }] }, { title: '', color: 'blue', events: [event(), event()] }]) assert.throws(() => api.parseDay(value));
	assert.throws(() => api.parseMonth({ version: 2, days: {} }, '2026-11'));
	assert.throws(() => api.parseMonth({ version: 1, days: { '2026-12-01': api.emptyDay() } }, '2026-11'));
	assert.deepEqual(api.sortedEvents([{ ...event('a'), time: '' }, { ...event('b'), time: '15:00' }, event('c')]).map(item => item.id), ['c', 'b', 'a']);
});

test('appointment colors are optional, validated, persisted and retained when coloring days', async () => {
	const { store } = environment();
	const day = { ...api.emptyDay(), events: [event('old'), { ...event('colored'), color: 'red', custom: 'bevar' }] };
	await store.saveDay('2026-11-01', day, api.emptyDay());
	assert.deepEqual((await store.read('2026-11')).days['2026-11-01'], day);
	await store.saveHighlights(['2026-11-01'], { color: 'blue' });
	assert.deepEqual((await store.read('2026-11')).days['2026-11-01'].events, day.events);
	for (const color of [null, '', '<script>', 3]) {
		assert.throws(() => api.parseDay({ ...day, events: [{ ...event(), color }] }));
	}
	assert.equal(api.parseDay({ ...day, events: [{ ...event(), color: 'archived-project' }] }).events[0].color, 'archived-project');
});

test('end times are optional, validated and preserved through calendar storage and bulk coloring', async () => {
	const { store } = environment();
	const day = { ...api.emptyDay(), events: [{ ...event(), time: '20:30', endTime: '21:30', color: 'blue' }, event('older')] };
	await store.saveDay('2026-11-01', day, api.emptyDay());
	await store.saveHighlights(['2026-11-01'], { color: 'green' });
	assert.deepEqual((await store.read('2026-11')).days['2026-11-01'].events, day.events);
	for (const [time, endTime] of [['', '10:30'], ['09:30', '09:30'], ['20:30', '19:30'], ['23:00', '01:00'], ['20:00', '25:00'], ['20:00', null], ['20:00', 12]]) {
		await assert.rejects(store.saveDay('2026-11-02', { ...day, events: [{ ...event(), time, endTime }] }, api.emptyDay()));
	}
	assert.equal((await store.read('2026-11')).days['2026-11-02'], undefined);
	assert.doesNotThrow(() => api.parseDay({ ...day, events: [{ ...event(), endTime: '' }] }));
});

test('timeline layout preserves real times and durations, separates overlaps and reuses adjacent slots', () => {
	const events = [
		{ id: 'test', title: 'Test', time: '20:30', endTime: '21:30' },
		{ id: 'meeting', title: 'Møde', time: '21:30', endTime: '22:30' },
		{ id: 'long', title: 'Lang', time: '08:00', endTime: '11:00' },
		{ id: 'short', title: 'Kort', time: '08:00', endTime: '08:30' },
		{ id: 'nested', title: 'Indeni', time: '08:15', endTime: '08:45' },
		{ id: 'reuse', title: 'Genbrug', time: '08:30', endTime: '09:00' },
		{ id: 'old', title: 'Uden sluttid', time: '23:50' },
		{ id: 'anytime', title: 'Uden tid', time: '' },
	];
	const before = structuredClone(events);
	const layout = api.layoutEvents(events);
	const item = id => layout.find(item => item.event.id === id);
	assert.deepEqual([item('test').start, item('test').end, item('test').column, item('test').columns], [1230, 1290, 0, 1]);
	assert.deepEqual([item('meeting').start, item('meeting').end, item('meeting').column, item('meeting').columns], [1290, 1350, 0, 1]);
	assert.equal(item('long').columns, 3);
	assert.equal(item('reuse').column, item('short').column);
	assert.equal(item('old').end, 1440);
	assert.equal(item('anytime'), undefined);
	for (const a of layout) for (const b of layout) {
		if (a !== b && a.start < b.end && b.start < a.end) assert.notEqual(a.column, b.column);
	}
	assert.deepEqual(events, before);
	assert.deepEqual(api.layoutEvents([]), []);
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
	assert.equal(api.loadSettings(undefined).rootFolder, 'pip');
	const legacyVault = { getFolderByPath: path => path === 'PowerYou' ? new api.TFolder(path) : null };
	assert.equal(api.loadSettings(null, legacyVault).rootFolder, 'PowerYou');
	assert.equal(api.loadSettings({ rootFolder: 'PowerYou' }).rootFolder, 'PowerYou');
	assert.equal(api.loadSettings({ rootFolder: 'Min mappe' }, legacyVault).rootFolder, 'Min mappe');
	assert.equal(api.loadSettings(null, { getFolderByPath: path => new api.TFolder(path) }).rootFolder, 'pip');
	assert.equal(api.loadSettings(undefined).dailyQuote, false);
	assert.equal(api.loadSettings({ dailyQuote: 'true' }).dailyQuote, false);
	assert.equal(api.loadSettings({ dailyQuote: true }).dailyQuote, true);
	assert.equal(api.loadSettings({ journalFolder: 'PowerYou/Journal' }).rootFolder, 'PowerYou');
	assert.equal(api.loadSettings({ journalFolder: 'Min boks/Journal' }).rootFolder, 'Min boks');
	assert.equal(api.loadSettings({ journalFolder: 'Dagbøger' }).rootFolder, 'Dagbøger');
	assert.equal(api.loadSettings({ rootFolder: 'Egne noter', journalFolder: 'PowerYou/Journal' }).rootFolder, 'Egne noter');
	const { store } = environment();
	assert.equal(store.path('2026-11'), 'pip/2026/november/Power Map.md');
	assert.equal(store.isMapPath('pip/2026/november/Power Map.md'), true);
	assert.equal(store.isMapPath('PowerYou/Power Map/2026/november.md'), true);
	assert.equal(store.isMapPath('pip/2026/november/01. november - søndag.md'), false);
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

const task = (repeat = 'once', start = '2026-12-31') => ({ id: 'todo', start, title: 'Ring til Anne', time: '', repeat, completed: [] });

test('tasks use civil dates across New Year, DST and short months without drifting', () => {
	const occurrences = (entry, dates) => dates.filter(date => api.occursOn(entry, date));
	const dates = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-07', '2027-01-14'];
	assert.deepEqual(occurrences(task(), dates), ['2026-12-31']);
	assert.deepEqual(occurrences({ ...task('daily'), until: '2027-01-07', skipped: ['2027-01-01'] }, dates), ['2026-12-31', '2027-01-07']);
	assert.deepEqual(occurrences(task('weekly'), dates), ['2026-12-31', '2027-01-07', '2027-01-14']);
	assert.ok(api.occursOn(task('weekly', '2026-03-22'), '2026-03-29'));
	assert.ok(api.occursOn(task('weekly', '2026-10-25'), '2026-11-01'));
	assert.deepEqual(occurrences(task('monthly'), ['2027-02-27', '2027-02-28', '2027-03-28', '2027-03-31', '2028-02-28', '2028-02-29']),
		['2027-02-28', '2027-03-31', '2028-02-29']);
});

test('one task note stores recurrence and independent checkmarks without creating calendar or journal files', async () => {
	const { store, contents } = environment();
	assert.deepEqual(await store.readTasks(), []);
	assert.equal(contents.size, 0);
	const path = 'pip/Huskeliste.md';
	assert.ok(store.isMapPath(path));
	const original = { ...task('daily'), location: 'Havnegade 1, København', extra: 7 };
	await store.saveTask(original);
	const checked = { ...original, completed: ['2026-12-31'] };
	await store.saveTask(checked, original);
	await assert.rejects(store.saveTask(null, original), /ændret/);
	const other = { ...task('weekly'), id: 'two', time: '10:00' };
	await store.saveTask(other);
	assert.deepEqual([...contents.keys()], [path]);
	assert.deepEqual(api.tasksOn(await store.readTasks(), '2026-12-31'), [other, checked]);
	assert.equal(api.tasksOn(await store.readTasks(), '2027-01-01')[0].completed.includes('2027-01-01'), false);
	await store.saveTask(original, checked);
	await store.saveTask(null, other);
	assert.deepEqual(await store.readTasks(), [original]);
	assert.equal(contents.size, 1);
});

test('a task note with both property names cannot silently hide or overwrite either list', () => {
	const old = { version: 1, tasks: [task()] };
	const mixed = note({ 'power-you-tasks': old, 'pip-tasks': { version: 1, tasks: [] } });
	assert.throws(() => api.readTasks(mixed), /to opgavelister/);
	assert.throws(() => api.changeTasks(mixed, () => assert.fail('unexpected write')), /to opgavelister/);
});

test('undated tasks stay outside the calendar and move atomically with their metadata and checkmark', async () => {
	const { store, contents } = environment();
	const date = '2027-01-03';
	const draft = { ...task('once', ''), done: false, color: 'blue', location: 'Havnegade 4', issue: 'https://example.org/a/b/issues/2', extra: 7 };
	await store.saveTask(draft);
	await store.saveTask({ ...task(), id: 'dated' });
	assert.deepEqual([...contents.keys()], ['pip/Huskeliste.md']);
	const stored = () => JSON.parse(api.getFrontMatterInfo(contents.get('pip/Huskeliste.md')).frontmatter)['pip-tasks'];
	assert.deepEqual(stored().tasks.map(t => t.id), ['dated']);
	assert.deepEqual(stored().inbox, [draft]);
	assert.deepEqual(api.tasksOn(await store.readTasks(), date), []);
	assert.deepEqual((await store.copyDays([date]))[0].tasks, []);
	await store.setTaskDone(draft, '', true);
	await assert.rejects(store.moveItem({ kind: 'task', item: draft }, '', date), /ændret/);
	const checked = { ...draft, done: true };
	assert.deepEqual(stored().inbox, [checked]);
	await store.moveItem({ kind: 'task', item: checked }, '', date);
	assert.equal(stored().inbox, undefined);
	const [planned] = api.tasksOn(await store.readTasks(), date);
	assert.deepEqual(planned, api.setSingleDate(checked, date));
	assert.deepEqual(planned.completed, [date]);
	assert.equal(planned.done, undefined);
	await store.saveTask(api.setSingleDate(planned, ''), planned);
	assert.deepEqual(stored().inbox, [checked]);
	const readInbox = async () => (await store.readTasks()).find(t => !t.start);
	await store.setTaskDone(await readInbox(), '', false);
	assert.deepEqual(await readInbox(), draft);
	await store.saveTask(null, await readInbox());
	assert.equal(stored().inbox, undefined);
	assert.equal((await store.readTasks()).length, 1);
	for (const patch of [{ time: '10:00' }, { repeat: 'weekly' }, { done: undefined }, { completed: [date] }, { count: 2 }]) {
		await assert.rejects(store.saveTask({ ...draft, ...patch }));
	}
	assert.throws(() => api.parseTasks({ version: 1, tasks: [task()], inbox: [draft] }), /forskellige/);
	assert.throws(() => api.parseTasks({ version: 1, tasks: [], inbox: [task()] }));
	assert.equal(contents.size, 1);
});

test('project overview keeps old and future singles but shows one next open date per series', () => {
	const now = '2026-12-23';
	assert.equal(api.overviewDate({ ...task('once', ''), done: false }, now), '');
	assert.equal(api.overviewDate(task('once', '2000-01-02'), now), '2000-01-02');
	assert.equal(api.overviewDate(task('once', '2040-01-02'), now), '2040-01-02');
	assert.equal(api.overviewDate({ ...task('daily', now), completed: [now], skipped: ['2026-12-24'] }, now), '2026-12-25');
	assert.equal(api.overviewDate({ ...task('weekly', now), weekdays: [0], interval: 3 }, now), '2027-01-11');
	assert.equal(api.overviewDate({ ...task('weekly', '2020-06-03'), count: 10 }, now), undefined);
	assert.equal(api.overviewDate({ ...task('daily', now), count: 1, completed: [now] }, now), undefined);
	assert.equal(api.overviewDate({ ...task('monthly', '2020-01-31'), interval: 2 }, now), '2027-01-31');
	assert.equal(api.overviewDate(task('ordinal', '2026-11-30'), now), '2026-12-28');
	assert.equal(api.overviewDate(task('yearly', '2024-02-29'), now), '2028-02-29');
	assert.equal(api.overviewDate({ ...task('yearly', '2024-02-29'), count: 1 }, now), undefined);
	assert.equal(api.overviewDate({ ...task('daily', '9999-12-31'), skipped: ['9999-12-31'] }, now), undefined);
});

test('checking several days of one series preserves other dates and rejects stale or skipped occurrences', async () => {
	const { store } = environment();
	const series = { ...task('daily'), skipped: ['2027-01-02'] };
	await store.saveTask(series);
	await Promise.all(['2026-12-31', '2027-01-01', '2027-01-01'].map(date => store.setTaskDone(series, date, true)));
	const [checked] = await store.readTasks();
	assert.deepEqual(checked.completed, ['2026-12-31', '2027-01-01']);
	await assert.rejects(store.setTaskDone(series, '2027-01-02', true), /ændret/);
	await store.setTaskDone(checked, '2026-12-31', false);
	const [current] = await store.readTasks();
	assert.deepEqual(current.completed, ['2027-01-01']);
	await store.saveTask({ ...current, title: 'Rettet' }, current);
	await assert.rejects(store.setTaskDone(checked, '2027-01-01', false), /ændret/);
	assert.deepEqual((await store.readTasks())[0].completed, ['2027-01-01']);
});

test('task validation, concurrent writes and open editor preserve unrelated note contents', async () => {
	const { store, files, contents, leaves } = environment();
	for (const patch of [
		{ repeat: 'never' }, { repeat: 'constructor' }, { title: ' ' }, { time: '24:00' }, { start: '2026-02-30' },
		{ until: '2025-01-01' }, { completed: ['bad'] }, { skipped: [null] }, { location: 'javascript:alert(1)' },
	]) await assert.rejects(store.saveTask({ ...task(), ...patch }));
	assert.equal(files.size, 0);
	const file = new api.TFile('pip/Huskeliste.md');
	files.set(file.path, file);
	const bad = note({ 'power-you-tasks': { version: 2, tasks: [] } });
	contents.set(file.path, bad);
	await assert.rejects(store.saveTask(task()));
	assert.equal(contents.get(file.path), bad);
	let text = note({ tags: ['egen'] }, 'Min huskeliste\n');
	const view = new api.MarkdownView();
	view.file = file; view.getMode = () => 'source';
	view.editor = {
		getValue: () => text, offsetToPos: offset => offset,
		replaceRange: (prefix, _start, end) => { text = prefix + text.slice(end); },
	};
	leaves.push({ view });
	await Promise.all([store.saveTask(task()), store.saveTask({ ...task(), id: 'two' })]);
	assert.equal((await store.readTasks()).length, 2);
	assert.ok(text.includes('egen') && text.endsWith('Min huskeliste\n'));
	assert.equal(contents.get(file.path), bad);
});

test('individual appointments preserve other edits and validate locations without following links', async () => {
	const { store } = environment();
	const date = '2026-11-01';
	const meeting = { ...event(), location: 'https://example.org/call?room=1' };
	await store.saveEvent(date, meeting);
	await store.saveHighlights([date], { title: 'Kursus' });
	await store.saveEvent(date, event('two'));
	await store.saveEvent(date, { ...meeting, location: 'Aarhus H' }, meeting);
	await assert.rejects(store.saveEvent(date, null, meeting), /ændret/);
	for (const location of ['file:///private', 'http://example.org', '//example.org', 'https://', 'https://user@example.com', 'data:text/html,test', 'https://a\n.example']) {
		await assert.rejects(store.saveEvent(date, { ...event('bad'), location }));
	}
	const day = (await store.read('2026-11')).days[date];
	assert.equal(day.title, 'Kursus');
	assert.deepEqual(day.events, [{ ...meeting, location: 'Aarhus H' }, event('two')]);
	await store.saveEvent(date, null, event('two'));
	assert.equal((await store.read('2026-11')).days[date].events.length, 1);
});

test('only canonical month, year and task storage notes are view destinations', () => {
	const store = new api.PowerMapStore({}, 'Egne noter/Dagbog');
	for (let i = 1; i <= 12; i++) {
		const month = '2027-' + String(i).padStart(2, '0');
		assert.deepEqual(store.destination(store.path(month)), { kind: 'month', date: month + '-01' });
	}
	assert.deepEqual(store.destination(store.yearPath('2026')), { kind: 'year', date: '2026-01-01' });
	assert.equal(store.destination('Egne noter/Dagbog/Huskeliste.md').kind, 'tasks');
	for (const path of ['pip/Huskeliste.md', 'Egne noter/Dagbog/0000/Power Map.md', 'Egne noter/Dagbog/2027/may/Power Map.md',
		'Egne noter/Dagbog/2027/maj/Min Power Map.md', 'Egne noter/Dagbog/2027/maj/ekstra/Power Map.md']) {
		assert.equal(store.destination(path), null);
	}
});

test('custom rules count calendar slots across partial weeks, skipped dates, DST and leap years', () => {
	const weekly = { ...task('weekly', '2026-12-22'), interval: 3, weekdays: [1, 4, 6], count: 13 };
	const dates = Array.from({ length: 110 }, (_, i) => new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10));
	const actual = dates.filter(date => api.occursOn(weekly, date));
	assert.equal(actual.length, 13);
	assert.deepEqual(actual.slice(0, 4), ['2026-12-22', '2026-12-25', '2026-12-27', '2027-01-12']);
	assert.equal(actual.at(-1), '2027-03-16');
	assert.equal(dates.filter(date => api.occursOn({ ...weekly, skipped: [actual[0]] }, date)).length, 12);
	const weekdays = { ...task('weekly', '2026-12-26'), weekdays: [0, 1, 2, 3, 4], count: 2 };
	assert.throws(() => api.parseTasks({ version: 1, tasks: [{ ...weekdays, count: undefined, until: '2026-12-27' }] }), /Ingen valgte/);
	assert.deepEqual(dates.filter(date => api.occursOn(weekdays, date)), ['2026-12-28', '2026-12-29']);
	assert.ok(api.occursOn(task('ordinal', '2026-12-22'), '2027-01-26'));
	assert.ok(api.occursOn(task('ordinal', '2026-12-29'), '2027-02-23'));
	assert.ok(api.occursOn({ ...task('daily', '2026-03-28'), interval: 2 }, '2026-03-30'));
	const leap = { ...task('yearly', '2024-02-29'), count: 2 };
	assert.ok(api.occursOn(leap, '2028-02-29'));
	assert.ok(!api.occursOn(leap, '2032-02-29'));
	for (const patch of [{ interval: 0 }, { weekdays: [] }, { weekdays: [7] }, { count: 1.5 }, { until: '2027-01-01' }]) {
		assert.throws(() => api.parseTasks({ version: 1, tasks: [{ ...weekly, ...patch }] }));
	}
});

test('a recurring appointment survives year changes, edits, exclusions and removal without future files', async () => {
	const { store, contents } = environment();
	const start = '2026-12-31';
	const single = { ...event(), time: '10:07', endTime: '11:32' };
	await store.saveEvent(start, single);
	const series = { ...single, schedule: { start, repeat: 'weekly', count: 3 } };
	await store.saveEvent(start, series, single);
	assert.deepEqual((await store.read('2026-12')).days[start].events, []);
	assert.deepEqual(api.appointmentsOn(await store.readSchedule(), '2027-01-07'), [series]);
	const edited = { ...series, schedule: { ...series.schedule, skipped: ['2027-01-07'] } };
	await store.saveEvent('2027-01-07', edited, series);
	assert.deepEqual(api.appointmentsOn(await store.readSchedule(), '2027-01-07'), []);
	assert.deepEqual(api.appointmentsOn(await store.readSchedule(), '2027-01-14'), [edited]);
	await assert.rejects(store.saveEvent(start, null, series));
	await store.saveEvent(start, null, edited);
	assert.deepEqual((await store.readSchedule()).appointments, []);
	assert.equal(contents.size, 2);
});

test('moving an appointment changes just its date, checks stale data, and preserves both days', async () => {
	const { store } = environment();
	const a = '2026-12-30', b = '2026-12-31', c = '2027-01-01';
	const item = { ...event(), color: 'green', location: 'Hjemme', endTime: '10:15', custom: 'gem' };
	const entry = { kind: 'event', item };
	await store.saveDay(a, { title: 'Kursus', color: 'red', events: [item, event('2')] }, api.emptyDay());
	await store.saveDay(b, { title: 'Fest', color: 'blue', events: [event('3')] }, api.emptyDay());
	await store.moveItem(entry, a, b);
	const { days } = await store.read('2026-12');
	assert.deepEqual(days[a], { title: 'Kursus', color: 'red', events: [event('2')] });
	assert.deepEqual(days[b], { title: 'Fest', color: 'blue', events: [event('3'), item] });
	await assert.rejects(store.moveItem(entry, a, c));
	await store.moveItem(entry, b, c);
	assert.deepEqual((await store.read('2027-01')).days[c].events, [item]);
	assert.deepEqual((await store.read('2026-12')).days[b].events, [event('3')]);
	await store.moveItem(entry, c, c, '13:00', '13:45');
	assert.deepEqual((await store.read('2027-01')).days[c].events, [{ ...item, time: '13:00', endTime: '13:45' }]);
	await assert.rejects(store.moveItem(entry, c, b));
});

test('moving a checked task and retiming a series isolate exactly one occurrence', async () => {
	const { store } = environment();
	const from = '2026-12-31', to = '2027-01-02';
	const once = { ...task(), completed: [from], time: '07:45' };
	await store.saveTask(once);
	await store.moveItem({ kind: 'task', item: once }, from, to);
	assert.deepEqual(await store.readTasks(), [{ ...once, start: to, completed: [to] }]);
	const recurring = { ...task('weekly'), id: 'series', completed: [from], location: 'Aarhus' };
	await store.saveTask(recurring);
	await store.moveItem({ kind: 'task', item: recurring }, from, to);
	const list = await store.readTasks();
	assert.deepEqual(api.tasksOn(list, from), []);
	assert.equal(api.tasksOn(list, to).length, 2);
	const detached = api.tasksOn(list, to).find(t => t.id !== 'todo');
	assert.deepEqual(detached.completed, [to]);
	assert.equal(detached.repeat, 'once');
	assert.equal(detached.location, 'Aarhus');
	assert.equal(api.tasksOn(list, '2027-01-07')[0].id, 'series');
	const appointment = { ...event(), schedule: { start: from, repeat: 'daily', count: 3 }, endTime: '11:00' };
	await store.saveEvent(from, appointment);
	await store.moveItem({ kind: 'event', item: appointment }, '2027-01-01', '2027-01-01', '10:00', '11:30');
	const data = await store.readSchedule();
	assert.equal(api.appointmentsOn(data, from)[0].time, '09:30');
	assert.equal(api.appointmentsOn(data, to)[0].time, '09:30');
	const occurrences = api.appointmentsOn(data, '2027-01-01');
	assert.equal(occurrences.length, 1);
	assert.equal(occurrences[0].endTime, '11:30');
	assert.notEqual(occurrences[0].id, appointment.id);
});

test('paste keeps gaps, appends items with fresh identities, and does not replace existing titles or colors', async () => {
	const { store } = environment();
	const first = '2026-12-29', last = '2026-12-31', target = '2027-03-27';
	const original = { ...event(), location: 'Hjemme', endTime: '10:00' };
	await store.saveDay(first, { title: 'Fri', color: 'red', events: [original] }, api.emptyDay());
	await store.saveDay(target, { title: 'Bevar', color: 'blue', events: [event('old')] }, api.emptyDay());
	await store.saveTask({ ...task('daily', first), until: last, completed: [first] });
	await store.saveEvent(last, { ...event('series'), time: '', untimed: true, schedule: { start: last, repeat: 'weekly' } });
	const copies = await store.copyDays([last, first]);
	await store.saveEvent(first, null, original);
	await store.pasteDays(copies, [target]);
	const { days } = await store.read('2027-03');
	assert.equal(days[target].title, 'Bevar');
	assert.equal(days[target].color, 'blue');
	assert.deepEqual(days[target].events[0], event('old'));
	const pasted = days[target].events[1];
	assert.notEqual(pasted.id, original.id);
	assert.deepEqual(pasted, { ...original, id: pasted.id });
	assert.equal(days['2027-03-28'], undefined);
	const untimed = days['2027-03-29'].events[0];
	assert.equal(untimed.untimed, true);
	assert.equal(untimed.schedule, undefined);
	const list = await store.readTasks();
	assert.equal(list.length, 3);
	assert.equal(list[1].repeat, 'once');
	assert.deepEqual(list[1].completed, []);
	assert.equal(list[2].start, '2027-03-29');
	await store.pasteDays([copies[0]], ['2027-04-01', '2027-04-02']);
	const april = (await store.read('2027-04')).days;
	assert.notEqual(april['2027-04-01'].events[0].id, april['2027-04-02'].events[0].id);
	assert.equal(april['2027-04-01'].title, 'Fri');
	assert.equal(april['2027-04-02'].color, 'red');
	await assert.rejects(store.pasteDays(copies, [target, first, last]));
});

test('a failed source write rolls back the other month without losing either day', async () => {
	const { store } = environment();
	const from = '2026-11-30', to = '2026-12-01';
	await store.saveEvent(from, event());
	await store.saveEvent(to, event('other'));
	const process = store.app.vault.process;
	store.app.vault.process = (file, change) => {
		if (file.path === store.path('2026-11')) throw new Error('Afvist');
		return process(file, change);
	};
	await assert.rejects(store.moveItem({ kind: 'event', item: event() }, from, to), /Afvist/);
	assert.deepEqual((await store.read('2026-11')).days[from].events, [event()]);
	assert.deepEqual((await store.read('2026-12')).days[to].events, [event('other')]);
});

test('tracking fields preserve custom IDs, validate input types and include unanswered days only where appropriate', () => {
	const defaults = api.loadSettings(undefined);
	assert.equal(defaults.trackMap, false);
	assert.equal(defaults.columns.length, 12);
	const custom = { id: 'custom-water', label: 'Vand', kind: 'number' };
	const columns = api.parseColumns([custom, ...defaults.columns.map(column => ({ ...column, hidden: column.id === 'book' }))]);
	assert.deepEqual(api.loadSettings({ columns }).columns, columns);
	assert.throws(() => api.parseColumns([custom, custom]));
	assert.throws(() => api.parseColumns([{ ...custom, label: '' }]));
	assert.throws(() => api.parseColumns([{ ...custom, id: 'map' }]));
	assert.throws(() => api.parseColumns([{ ...custom, id: 'elapsed' }]));
	assert.throws(() => api.parseColumns([{ ...custom, hidden: true }]));
	const rows = [{ asleep: '23:30', up: '07:30', book: false, diet: 1, mood: 0, meditation: 400 },
		{ asleep: '00:30', up: '07:00', book: true, diet: 2, mood: 90, meditation: 500 }, {}];
	const summary = id => api.summary(rows, columns.find(c => c.id === id));
	assert.equal(summary('asleep'), '00:00');
	assert.equal(summary('up'), '07:15');
	assert.equal(summary('sleep'), '7 t. 15 min.');
	assert.equal(summary('book'), '1/2');
	assert.equal(summary('diet'), '3');
	assert.equal(summary('mood'), '45 %');
	assert.equal(summary('meditation'), '7:30');
	assert.equal(summary('performance'), '–');
	assert.equal(api.sleepMinutes({ up: '07:00' }), undefined);
	assert.equal(api.sleepMinutes({ asleep: '22:30', up: '06:00' }), 450);
});

test('yearly tracking notes are lazy, preserve markdown and unrelated fields, and reject invalid or stale writes', async () => {
	const { store, contents, files } = environment();
	const date = '2026-12-31', path = 'pip/2026/Power Tracking.md';
	assert.deepEqual(await store.readTracking('2026'), { version: 1, days: {} });
	assert.equal(files.size, 0);
	assert.equal(store.destination(path).kind, 'tracking');
	for (const patch of [{ mood: 101 }, { workout: 0 }, { up: '25:30' }, { meditation: -2 }, { diet: 4 }]) {
		await assert.rejects(store.saveTracking(date, patch, {}));
	}
	assert.equal(files.size, 0);
	await Promise.all([store.saveTracking(date, { book: false }, {}), store.saveTracking(date, { mood: 0 }, {})]);
	contents.set(path, contents.get(path) + 'Min egen note\n');
	await store.saveTracking(date, { 'custom-water': 1.5, notes: 'Rolig aften' }, {});
	await assert.rejects(store.saveTracking(date, { book: true }, {}));
	await store.saveTracking(date, { mood: undefined }, { mood: 0 });
	assert.deepEqual((await store.readTracking('2026')).days[date], { book: false, 'custom-water': 1.5, notes: 'Rolig aften' });
	assert.ok(contents.get(path).endsWith('Min egen note\n'));
	await store.saveTracking('2027-01-01', { asleep: '23:00', up: '07:00' }, {});
	assert.equal(contents.size, 2);
	const bad = note({ 'power-tracking': { version: 1, days: { '2027-01-01': {} } } });
	contents.set(path, bad);
	await assert.rejects(store.saveTracking(date, { book: true }, {}));
	assert.equal(contents.get(path), bad);
});

test('sleep stages distinguish actual sleep estimates and final rise from the full session and reject naps', () => {
	const start = new Date(2026, 11, 31, 22, 30).getTime();
	const iso = minutes => new Date(start + minutes * 60000).toISOString();
	const read = (attributes, date = '2027-01-01', end = 540) => api.sleepRecord(iso(0), iso(end), attributes, date, start + 600 * 60000);
	assert.deepEqual(read({}), { asleep: '22:30', up: '07:30', elapsed: 540, sleepSource: 'session' });
	const attributes = { stageTypes: [1, 'light', 3, 5, 7, 'out_of_bed'], stageStartTimes: [0, 20, 100, 105, 500, 530].map(iso),
		stageEndTimes: [20, 100, 105, 500, 530, 540].map(iso) };
	assert.deepEqual(read(attributes), { asleep: '22:50', up: '07:20', elapsed: 510, sleepSource: 'stages' });
	assert.equal(read({ ...attributes, stageTypes: [1, 2, 3, 5, 7, 1] }).sleepSource, 'onset');
	assert.equal(read({}, '2026-12-31'), undefined);
	assert.equal(read({}, '2027-01-01', 120), undefined);
	assert.equal(read({}, '2027-01-01', 700), undefined);
	assert.equal(api.sleepRecord('unavailable', iso(540), attributes, '2027-01-01'), undefined);
});

test('Home Assistant stays opt-in, reads only configured sensors and never replaces manual times', async () => {
	const { store } = environment();
	const config = { url: 'https://ha.example.org', token: 'test-only', start: 'sensor.a_start', end: 'sensor.a_end', duration: 'sensor.a_duration' };
	for (const patch of [{ url: 'http://homeassistant.local:8123' }, { url: 'https://test:secret@ha.example.org' }, { start: '../states' }]) {
		assert.throws(() => api.parseConnection({ ...config, ...patch }));
	}
	const local = new Map(), secrets = new Map();
	const app = { loadLocalStorage: k => local.get(k), saveLocalStorage: (k, v) => local.set(k, v),
		secretStorage: { setSecret: (k, v) => secrets.set(k, v), getSecret: k => secrets.get(k) } };
	const calls = [], writes = [];
	const sync = new api.SleepSync(app, store, (date, patch) => writes.push({ date, patch }));
	const now = new Date();
	const wake = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const sensorValues = { 'sensor.a_start': new Date(wake - 8 * 3600000).toISOString(), 'sensor.a_end': new Date(wake).toISOString(), 'sensor.a_duration': '480' };
	api.network.read = async request => {
		calls.push(request);
		const id = request.url.split('/').at(-1);
		return { status: 200, text: JSON.stringify({ entity_id: id, state: sensorValues[id], attributes: {} }) };
	};
	await sync.sync();
	assert.equal(calls.length, 0);
	api.setConnection(app, config);
	assert.deepEqual([...local.values()], [true]);
	sync.reset();
	await Promise.all([sync.sync(), sync.sync()]);
	assert.equal(calls.length, 3);
	assert.equal(writes.length, 1);
	assert.equal(writes[0].patch.elapsed, 480);
	assert.deepEqual(calls.map(c => c.url), Object.keys(sensorValues).map(id => config.url + '/api/states/' + id));
	assert.ok(calls.every(c => c.headers.Authorization === 'Bearer test-only' && !c.body));
	const { date, patch } = writes[0];
	await store.saveTracking(date, { up: '07:35', elapsed: undefined, sleepSource: 'manual' }, patch);
	await sync.sync(true);
	assert.equal(calls.length, 3);
	assert.equal((await store.readTracking(date.slice(0, 4))).days[date].up, '07:35');
	await store.saveTracking(date, { asleep: undefined }, patch);
	sync.reset();
	await sync.sync();
	assert.equal(calls.length, 3);
	await sync.sync(true);
	assert.equal(calls.length, 6);
	const partial = (await store.readTracking(date.slice(0, 4))).days[date];
	assert.deepEqual(partial, { asleep: patch.asleep, up: '07:35', sleepSource: 'imported-start' });
	api.setConnection(app);
	assert.equal(api.connection(app), undefined);
	assert.deepEqual([...secrets.values()], ['']);
});

const jsonResponse = (data, status = 200) => ({ status, text: JSON.stringify(data) });
const graphApp = { tenant: '11111111-2222-3333-4444-555555555555', client: '22222222-3333-4444-5555-666666666666' };
const workRange = (workLocationType, start, end) => ({
	workLocationType, start: { dateTime: start, timeZone: 'Romance Standard Time' },
	end: { dateTime: end, timeZone: 'Romance Standard Time' },
});

test('work plan reads only selected dates and location types and handles mixed days, categories and exclusive ends', async () => {
	const calls = [];
	const office = workRange('office', '2026-03-30T08:00:00', '2026-03-30T12:00:00');
	const same = workRange('remote', '2026-03-30T13:00:00', '2026-03-30T18:00:00');
	const timeOff = workRange('timeOff', '2026-02-26T00:00:00', '2026-03-03T00:00:00.0000000');
	api.network.read = async req => {
		calls.push(req);
		if (req.url.includes('calendarView')) return jsonResponse({ value: [
			{ ...timeOff, isAllDay: true, categories: ['Sygdom'] }, { ...office, isAllDay: false, categories: ['Ferie'] },
			{ ...office, isAllDay: true, isCancelled: true, categories: ['Helligdag'] },
		] });
		if (req.url.includes('page=2')) return jsonResponse({ value: [same, timeOff] });
		return jsonResponse({ value: [office], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/settings/workHoursAndLocations/occurrencesView?page=2' });
	};
	const plain = await api.workMonth('2026-03', 'fake', false);
	assert.deepEqual(plain, { '2026-03-01': 'away', '2026-03-02': 'away', '2026-03-30': 'mixed' });
	assert.equal(calls.length, 2);
	assert.equal(new URL(calls[0].url).searchParams.get('$select'), 'start,end,workLocationType');
	assert.ok(calls.every(c => c.headers.Authorization === 'Bearer fake' && !c.body));
	const withAbsence = await api.workMonth('2026-03', 'fake', true);
	assert.equal(withAbsence['2026-03-01'], 'sick');
	assert.equal(withAbsence['2026-03-30'], 'mixed');
	const query = new URL(calls.at(-1).url).searchParams;
	assert.equal(query.get('$select'), 'start,end,categories,isAllDay,isCancelled');
	assert.equal(query.get('$filter'), 'isAllDay eq true');
	assert.ok(calls.every(c => !/subject|body|attendees|timeOffDetails|placeId/i.test(c.url)));
	api.network.read = async req => {
		assert.equal(new URL(req.url).hostname, 'graph.microsoft.com');
		return jsonResponse({ value: [], '@odata.nextLink': 'https://untrusted.example/v1.0/me' });
	};
	await assert.rejects(api.workMonth('2026-03', 'fake', false), /Ufuldstændig/);
});

test('Outlook login, coalesced refresh, local overrides and disconnection keep schedules and tokens separate', async () => {
	const local = new Map(), secrets = new Map(), calls = [];
	const app = { loadLocalStorage: k => local.get(k), saveLocalStorage: (k,v) => local.set(k, structuredClone(v)),
		secretStorage: { setSecret: (k,v) => secrets.set(k,v), getSecret: k => secrets.get(k) } };
	const work = new api.WorkCalendar(app, () => {});
	const month = '2026-11', date = month + '-05';
	api.network.read = async req => {
		calls.push(req);
		if (req.url.endsWith('/devicecode')) return jsonResponse({ device_code: 'test-device', user_code: 'test-code', expires_in: 300 });
		if (req.url.endsWith('/token')) return jsonResponse({ access_token: 'secret-access', refresh_token: 'secret-refresh' });
		return jsonResponse({ value: [{ ...workRange('office', date + 'T09:00:00', date + 'T17:00:00'), subject: 'sensitive', placeId: 'private' }] });
	};
	await work.refresh(month);
	assert.equal(calls.length, 0);
	await assert.rejects(api.beginLogin({ ...graphApp, tenant: '../test' }));
	const grant = await api.beginLogin(graphApp);
	assert.equal(grant.code, 'test-code');
	const consent = new URLSearchParams(calls[0].body);
	assert.equal(consent.get('scope'), 'https://graph.microsoft.com/Calendars.Read offline_access');
	const login = await api.redeem(graphApp, grant);
	work.configure('blue', false, { ...graphApp, refresh: login.refresh });
	await Promise.all([work.refresh(month), work.refresh(month)]);
	assert.equal(calls.length, 4);
	assert.equal(work.status(date), 'office');
	work.correct(date, 'remote');
	await work.refresh(month, true);
	assert.equal(work.status(date), 'remote');
	assert.doesNotMatch(JSON.stringify([...local.values()]), /secret|sensitive|private|access_token/);
	assert.match([...secrets.values()][0], /secret-refresh/);
	const reloaded = new api.WorkCalendar(app, () => {});
	assert.equal(reloaded.status(date), 'remote');
	reloaded.correct(date);
	assert.equal(reloaded.status(date), 'office');
	api.network.read = async () => { throw new Error('offline'); };
	await reloaded.refresh(month, true);
	assert.ok(reloaded.errors.get(month));
	assert.equal(reloaded.status(date), 'office');
	reloaded.clear();
	assert.equal([...secrets.values()][0], '');
	assert.equal(reloaded.status(date), undefined);
});

test('Forgejo query keeps tokens on the configured repository and only offers real open issues', async () => {
	const repo = 'https://git.example/sub/tfb/plugin';
	const secrets = new Map();
	const app = { secretStorage: { getSecret: k => secrets.get(k), setSecret: (k,v) => secrets.set(k,v) } };
	const color = { ...api.DEFAULT_COLORS[0], repo, twitch: '12345' };
	assert.deepEqual(api.parseColors([color])[0], color);
	api.saveIssueToken(app, color, 'test-only');
	assert.equal(api.issueToken(app, color), 'test-only');
	assert.equal(api.issueToken(app, { ...color, repo: 'https://other.invalid/tfb/plugin' }), '');
	assert.throws(() => api.repository('https://token@private.example/tfb/test'));
	assert.throws(() => api.repository('http://git.example/owner/name'));
	assert.throws(() => api.repository('https://git.example/owner/name?q=123'));
	api.network.read = async req => {
		const url = new URL(req.url);
		assert.equal(url.pathname, '/sub/api/v1/repos/tfb/plugin/issues');
		assert.equal(req.headers.Authorization, 'token test-only');
		assert.equal(url.searchParams.get('type'), 'issues');
		assert.equal(url.searchParams.get('q'), 'feature & bug');
		assert.equal(url.searchParams.get('page'), '2');
		return jsonResponse([
			{ number: 11, title: 'Weekend', state: 'open', html_url: 'https://other.invalid/', body: 'private' },
			{ number: 12, title: 'PR', state: 'open', pull_request: {} },
			{ number: 13, title: 'Closed', state: 'closed' },
		]);
	};
	const { items } = await api.issues(repo + '.git', 'test-only', 'feature & bug', 2);
	assert.deepEqual(items, [{ title: 'Weekend', link: repo + '/issues/11', number: 11 }]);
	const task = { id: 'forge', title: 'TFB', time: '', start: '2026-01-03', repeat: 'once', completed: [], color: 'green', issue: items[0].link };
	assert.deepEqual(api.parseTasks({ version: 1, tasks: [task] }).tasks[0], task);
	assert.throws(() => api.parseTasks({ version: 1, tasks: [{ ...task, issue: 'javascript:alert(1)' }] }));
	assert.throws(() => api.parseDay({ ...api.emptyDay(), events: [{ ...event(), issue: 'https://user:pass@bad.example/issues/1' }] }));
});

const feed = ['BEGIN:VCALENDAR','VERSION:2.0','NAME:ExampleChannel','BEGIN:VEVENT',
	'DTSTART;TZID=/Europe/Copenhagen:20260329T190000','DTEND;TZID=/Europe/Copenhagen:20260329T210000',
	'SUMMARY:<script> @everyone & ',' folded\\, title','CATEGORIES:Demo','END:VEVENT',
	'BEGIN:VEVENT','DTSTART:20260328T190000Z','DTEND:20260328T203000Z','SUMMARY:UTC','END:VEVENT',
	'BEGIN:VEVENT','DTSTART:20260328T180000Z','DTEND:20260328T190000Z','STATUS:CANCELLED','END:VEVENT',
	'END:VCALENDAR'].join('\r\n');

test('Twitch dates honor local DST, folded titles, UTC, cancellation and safe Discord and HTML output', async () => {
	const streams = api.parseStreams(feed, 'purple');
	assert.equal(streams.length, 2);
	assert.equal(streams[0].start, Date.parse('2026-03-28T19:00:00Z'));
	assert.equal(streams[1].start, Date.parse('2026-03-29T17:00:00Z'));
	assert.equal(streams[1].end, Date.parse('2026-03-29T19:00:00Z'));
	assert.equal(streams[1].title, '<script> @everyone & folded, title · Demo');
	assert.equal(api.twitchId('webcal://api.twitch.tv/helix/schedule/icalendar?broadcaster_id=1234'), '1234');
	assert.throws(() => api.twitchId('https://other.invalid/?broadcaster_id=1234'));
	const html = api.shareSchedule(streams, '1234', 'html');
	assert.doesNotMatch(html, /<script>/);
	assert.match(html, /&lt;script&gt;/);
	assert.match(html, /www.twitch.tv\/ExampleChannel\/schedule/);
	const discord = api.shareSchedule(streams, '1234', 'discord');
	assert.doesNotMatch(discord, /@everyone|<script>/);
	assert.ok(discord.includes('<t:' + streams[1].start / 1000 + ':F>'));
	let calls = 0;
	api.network.read = async req => {
		calls++;
		assert.deepEqual(req, { url: api.feedUrl('1234'), throw: false });
		return { status: 200, text: feed };
	};
	const feeds = new api.TwitchFeeds(() => {});
	const color = { ...api.DEFAULT_COLORS[0], twitch: '1234' };
	await feeds.refresh(api.DEFAULT_COLORS);
	assert.equal(calls, 0);
	await Promise.all([feeds.refresh([color]), feeds.refresh([color])]);
	await feeds.refresh([color]);
	assert.equal(calls, 1);
	assert.ok(feeds.forDate([color], api.dateOf(streams[0].start)).some(s => s.title === 'UTC'));
	assert.equal(feeds.read({ ...color, twitch: '456' }), undefined);
	api.network.read = async () => { throw new Error('offline'); };
	await feeds.refresh([color], true);
	assert.ok(feeds.read(color).error);
	assert.ok(feeds.forDate([color], api.dateOf(streams[0].start)).some(s => s.title === 'UTC'));
});

test('weekly Twitch broadcasts keep the channel wall time across DST boundaries, exceptions and year changes', () => {
	const weekly = ['BEGIN:VCALENDAR','NAME:Demo','BEGIN:VEVENT','DTSTART;TZID=/America/Los_Angeles:20250102T190000',
		'DTEND;TZID=/America/Los_Angeles:20250102T230000','SUMMARY:Torsdag',
		'RRULE:FREQ=WEEKLY;BYDAY=TH','EXDATE;TZID=/America/Los_Angeles:20260319T190000','END:VEVENT','END:VCALENDAR'].join('\n');
	const starts = api.parseStreams(weekly, 'purple', 2026).map(s => new Date(s.start).toISOString());
	assert.ok(starts.includes('2026-03-06T03:00:00.000Z'));
	assert.ok(starts.includes('2026-03-13T02:00:00.000Z'));
	assert.ok(!starts.some(s => s.startsWith('2026-03-20')));
	assert.ok(starts.includes('2026-03-27T02:00:00.000Z'));
	assert.ok(starts.includes('2027-01-01T03:00:00.000Z'));
	assert.equal(api.parseStreams(weekly.replace('BYDAY=TH', 'BYDAY=TH;COUNT=4'), 'purple', 2026).length, 0);
});
