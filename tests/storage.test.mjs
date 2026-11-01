import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const host = `
export const normalizePath = path => path.replace(/\\\\/g, '/').replace(/\\/+/g, '/').replace(/^\\/|\\/$/g, '');
export class TFile { constructor(path) { this.path = path; } }
export class TFolder { constructor(path) { this.path = path; } }
`;
const compiled = await build({
	stdin: { contents: `export * from './src/data/dates'; export * from './src/data/store'; export * from './src/data/template'; export * from './src/data/paths'; export * from 'obsidian';`, resolveDir: process.cwd() },
	bundle: true, write: false, format: 'esm', platform: 'node',
	plugins: [{ name: 'obsidian-host', setup(builder) {
		builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'host' }));
		builder.onLoad({ filter: /.*/, namespace: 'host' }, () => ({ contents: host, loader: 'js' }));
	} }],
});
const api = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

function environment() {
	const files = new Map();
	const contents = new Map();
	const opened = [];
	const settings = { rootFolder: 'PowerYou' };
	const app = {
		workspace: { getLeaf: () => ({ openFile: async file => { opened.push(file.path); } }) },
		vault: {
			getAbstractFileByPath: path => files.get(path),
			createFolder: async path => { files.set(path, new api.TFolder(path)); },
			create: async (path, content) => {
				assert.equal(files.has(path), false);
				const file = new api.TFile(path); files.set(path, file); contents.set(path, content); return file;
			},
		},
		fileManager: { renameFile: async (file, path) => {
			assert.equal(files.has(path), false);
			const content = contents.get(file.path);
			files.delete(file.path); contents.delete(file.path);
			file.path = path; files.set(path, file); contents.set(path, content);
		} },
	};
	return { store: new api.JournalStore(app, () => settings), settings, files, contents, opened };
}

test('date navigation validates dates and handles month, year and daylight-saving boundaries', () => {
	assert.equal(api.isDateKey('2024-02-29'), true);
	assert.equal(api.isDateKey('2026-02-29'), false);
	assert.equal(api.isDateKey('0000-01-01'), false);
	assert.equal(api.addDays('2026-12-31', 1), '2027-01-01');
	assert.equal(api.addDays('2026-11-01', -1), '2026-10-31');
	assert.equal(api.addDays('2026-03-29', 1), '2026-03-30');
});

test('each date has one Markdown file under the matching year and month', async () => {
	const { store, files, contents } = environment();
	assert.equal(store.path('2026-11-01'), 'PowerYou/2026/november/01. november - søndag.md');
	assert.equal(files.size, 0);
	const [first, again] = await Promise.all([store.ensure('2026-11-01'), store.ensure('2026-11-01')]);
	assert.equal(first, again);
	assert.equal(contents.size, 1);
	await store.ensure('2026-12-01');
	await store.ensure('2027-01-01');
	assert.ok(files.get('PowerYou/2026/november') instanceof api.TFolder);
	assert.ok(files.get('PowerYou/2026/december') instanceof api.TFolder);
	assert.ok(files.get('PowerYou/2027/januar') instanceof api.TFolder);
	assert.equal(store.dateForPath(first.path), '2026-11-01');
	assert.equal(store.dateForPath('PowerYou/2026-11-01.md'), '2026-11-01');
	assert.equal(store.dateForPath('PowerYou/2026/11/2026-11-01.md'), '2026-11-01');
	assert.equal(store.dateForPath('PowerYou/2026/november/01. november - mandag.md'), null);
	assert.equal(store.dateForPath('PowerYou/2026/oktober/01. november - søndag.md'), null);
	assert.equal(store.dateForPath('PowerYou/2026/10/2026-11-01.md'), null);
	assert.equal(store.dateForPath('PowerYou/2026/11/2026-11-01.txt'), null);
	assert.equal(store.dateForPath('Elsewhere/2026/11/2026-11-01.md'), null);
});

test('the original template retains its lists and links with Danish headings and only date controls', () => {
	const template = api.journalTemplate();
	for (const heading of ['## I dag er jeg taknemmelig for', '## Opgaver', '## Hvordan er det gået i dag?', '### Sejre', '### Forbedringer']) {
		assert.ok(template.includes(heading));
	}
	assert.equal(template.split('\n').filter(line => line === '- ').length, 9);
	assert.equal(template.split('\n').filter(line => line.startsWith('- [ ]')).length, 4);
	assert.ok(template.includes('- [ ] Mad til i morgen?'));
	assert.ok(template.includes('🗓️ Kalender'));
	assert.ok(template.includes('🎯 Registrering'));
	assert.ok(template.includes('1RpVv7hTrpDsabGgkqe3UuzEz4iPx0Ai-LYthKsacQnE'));
	assert.ok(template.includes('1JLkNoSHD-9OBTDDtssehd4y2Ryz05Q6nazqPiPi2nUk'));
	assert.equal((template.match(/```power-you/g) ?? []).length, 1);
	assert.doesNotMatch(template, /Todos|Wins|Tracking|Morning|Performance|^---/m);
});

test('both older journal formats move without changing their content or file identity', async () => {
	for (const oldPath of ['PowerYou/2026-11-01.md', 'PowerYou/2026/11/2026-11-01.md']) {
	const { store, files, contents } = environment();
	const file = new api.TFile(oldPath);
	const text = '---\npower-you:\n  sleep: 8\n---\nMine egne ord\n';
	files.set(oldPath, file); contents.set(oldPath, text);
	const migrated = await store.ensure('2026-11-01');
	assert.equal(migrated, file);
	assert.equal(migrated.path, store.path('2026-11-01'));
	assert.equal(contents.get(migrated.path), text);
	assert.equal(files.has(oldPath), false);
	assert.equal(await store.ensure('2026-11-01'), migrated);
	}
});

test('existing journals and duplicate dates are never overwritten or merged', async () => {
	const { store, files, contents } = environment();
	const file = await store.ensure('2026-11-01');
	contents.set(file.path, 'Min journal med egne overskrifter');
	const oldPath = 'PowerYou/2026-11-01.md';
	files.set(oldPath, new api.TFile(oldPath)); contents.set(oldPath, 'En anden note');
	assert.equal(await store.ensure('2026-11-01'), file);
	assert.equal(contents.get(file.path), 'Min journal med egne overskrifter');
	assert.equal(contents.get(oldPath), 'En anden note');
});

test('path validation and a failed creation do not break later opens', async () => {
	const { store, files, opened } = environment();
	for (const path of ['../Notes', '.obsidian/Notes', '/outside', 'C:\\Notes', 'Notes?']) assert.throws(() => api.validateJournalFolder(path));
	assert.throws(() => store.path('2026-02-30'));
	files.set('PowerYou/2026', new api.TFile('PowerYou/2026'));
	await assert.rejects(store.ensure('2026-11-01'));
	files.delete('PowerYou/2026');
	await store.open('2026-11-01');
	assert.deepEqual(opened, [store.path('2026-11-01')]);
	const separatePane = [];
	await store.open('2026-11-02', { openFile: async file => { separatePane.push(file.path); } });
	assert.deepEqual(separatePane, [store.path('2026-11-02')]);
	assert.equal(opened.length, 1);
});

test('queued creation retains the folder selected when the action began', async () => {
	const { store, settings, files } = environment();
	const pending = store.ensure('2026-11-01');
	settings.rootFolder = 'Anden mappe';
	await pending;
	assert.equal(files.has('PowerYou/2026/november/01. november - søndag.md'), true);
	assert.equal(files.has('Anden mappe/2026/november/01. november - søndag.md'), false);
});


test('Danish month and weekday paths round-trip independently of the device locale', () => {
	assert.equal(api.journalRelativePath('2026-11-01'), '2026/november/01. november - søndag.md');
	assert.equal(api.journalRelativePath('2026-10-31'), '2026/oktober/31. oktober - lørdag.md');
	assert.equal(api.journalRelativePath('2027-01-01'), '2027/januar/01. januar - fredag.md');
	assert.equal(api.journalRelativePath('2024-02-29'), '2024/februar/29. februar - torsdag.md');
	const months = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
	for (let month = 1; month <= 12; month++) {
		const date = `2024-${String(month).padStart(2, '0')}-29`;
		const path = api.journalRelativePath(date);
		assert.equal(path.split('/')[1], months[month - 1]);
		assert.equal(api.dateFromJournalPath(path), date);
	}
	assert.equal(api.dateFromJournalPath('2026/februar/29. februar - søndag.md'), null);
	assert.equal(api.dateFromJournalPath('2026/november/1. november - søndag.md'), null);
});

test('journals previously under Journal move to the shared root without losing content', async () => {
	for (const old of ['PowerYou/Journal/2026/november/01. november - søndag.md', 'PowerYou/Journal/2026/11/2026-11-01.md', 'PowerYou/Journal/2026-11-01.md']) {
		const { store, files, contents } = environment();
		const file = new api.TFile(old);
		files.set(old, file); contents.set(old, '# Mine egne ord\n');
		assert.equal(store.dateForPath(old), '2026-11-01');
		const moved = await store.ensure('2026-11-01');
		assert.equal(moved, file);
		assert.equal(file.path, 'PowerYou/2026/november/01. november - søndag.md');
		assert.equal(contents.get(file.path), '# Mine egne ord\n');
		assert.equal(files.has(old), false);
	}
});
