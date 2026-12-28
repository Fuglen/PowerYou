import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const host = `
export const normalizePath = path => path.replace(/\\\\/g, '/').replace(/\\/+/g, '/').replace(/^\\/|\\/$/g, '');
export class TFile { constructor(path) { this.path = path; } }
export class TFolder { constructor(path) { this.path = path; } }
export class MarkdownView {}
export function getFrontMatterInfo(content) {
 const match = /^---\\r?\\n([\\s\\S]*?)^---(?:\\r?\\n|$)/m.exec(content);
 return match && match.index === 0 ? { exists:true, contentStart:match[0].length } : { exists:false, contentStart:0 };
}
`;
const compiled = await build({
	stdin: { contents: `export * from './packages/core/data/dates'; export * from './packages/obsidian-plugin/data/store'; export * from './packages/obsidian-plugin/data/template'; export * from './packages/core/data/reflections'; export * from './packages/obsidian-plugin/data/paths'; export * from 'obsidian';`, resolveDir: process.cwd() },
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
	const leaves = [];
	const settings = { rootFolder: 'pip' };
	const app = {
		workspace: { getLeaf: () => ({ openFile: async file => { opened.push(file.path); } }), getLeavesOfType: () => leaves },
		vault: {
			getAbstractFileByPath: path => files.get(path),
			createFolder: async path => { files.set(path, new api.TFolder(path)); },
			create: async (path, content) => {
				assert.equal(files.has(path), false);
				const file = new api.TFile(path); files.set(path, file); contents.set(path, content); return file;
			},
			process: async (file, change) => { contents.set(file.path, change(contents.get(file.path))); },
		},
		fileManager: { renameFile: async (file, path) => {
			assert.equal(files.has(path), false);
			const content = contents.get(file.path);
			files.delete(file.path); contents.delete(file.path);
			file.path = path; files.set(path, file); contents.set(path, content);
		} },
	};
	return { store: new api.JournalStore(app, () => settings), settings, files, contents, opened, leaves };
}

test('date utilities validate dates and handle month, year and daylight-saving boundaries', () => {
	assert.equal(api.isDateKey('2024-02-29'), true);
	assert.equal(api.isDateKey('2026-02-29'), false);
	assert.equal(api.isDateKey('0000-01-01'), false);
	assert.equal(api.addDays('2026-12-31', 1), '2027-01-01');
	assert.equal(api.addDays('2026-11-01', -1), '2026-10-31');
	assert.equal(api.addDays('2026-03-29', 1), '2026-03-30');
});

test('each date has one Markdown file under the matching year and month', async () => {
	const { store, files, contents } = environment();
	assert.equal(store.path('2026-11-01'), 'pip/2026/november/01. november - søndag.md');
	assert.equal(files.size, 0);
	const [first, again] = await Promise.all([store.ensure('2026-11-01'), store.ensure('2026-11-01')]);
	assert.equal(first, again);
	assert.equal(contents.size, 1);
	await store.ensure('2026-12-01');
	await store.ensure('2027-01-01');
	assert.ok(files.get('pip/2026/november') instanceof api.TFolder);
	assert.ok(files.get('pip/2026/december') instanceof api.TFolder);
	assert.ok(files.get('pip/2027/januar') instanceof api.TFolder);
	assert.equal(store.dateForPath(first.path), '2026-11-01');
	assert.equal(store.dateForPath('pip/2026-11-01.md'), '2026-11-01');
	assert.equal(store.dateForPath('pip/2026/11/2026-11-01.md'), '2026-11-01');
	assert.equal(store.dateForPath('pip/2026/november/01. november - mandag.md'), null);
	assert.equal(store.dateForPath('pip/2026/oktober/01. november - søndag.md'), null);
	assert.equal(store.dateForPath('pip/2026/10/2026-11-01.md'), null);
	assert.equal(store.dateForPath('pip/2026/11/2026-11-01.txt'), null);
	assert.equal(store.dateForPath('Elsewhere/2026/11/2026-11-01.md'), null);
});

test('the journal template has just one dated overview, with room for free notes', () => {
	assert.equal(api.journalTemplate('2026-11-01'), '```pip-day\n2026-11-01\n```\n\n');
});

test('opening an old standard journal replaces old links and adds one day overview', async () => {
	const { store, files, contents } = environment();
	const path = store.path('2026-11-01');
	const file = new api.TFile(path);
	const oldLinks = '[🗓️ Kalender](https://docs.google.com/spreadsheets/d/1RpVv7hTrpDsabGgkqe3UuzEz4iPx0Ai-LYthKsacQnE/edit?gid=903224565#gid=903224565)   [🎯 Registrering](https://docs.google.com/spreadsheets/d/1JLkNoSHD-9OBTDDtssehd4y2Ryz05Q6nazqPiPi2nUk/edit?gid=1569115609#gid=1569115609)';
	files.set(path, file);
	contents.set(path, `\`\`\`power-you\n\`\`\`\n\n${oldLinks}\n# Mine egne ord\n[Mit eget link](https://example.com)\n`);
	await store.ensure('2026-11-01');
	assert.equal(contents.get(path), api.dayOverviewBlock('2026-11-01') + '\n\n# Mine egne ord\n[Mit eget link](https://example.com)\n');
	assert.equal(api.migrateJournal(contents.get(path), '2026-11-01'), contents.get(path));
});

test('a standalone old date panel becomes a dated overview', () => {
	assert.equal(api.migrateJournal('Før\n```power-you\n2026-11-02\n```\nEfter\n', '2026-11-01'),
		'Før\n' + api.dayOverviewBlock('2026-11-01') + '\n\nEfter\n');
});

test('migration removes only the standard top link and keeps a manually placed link', () => {
	const date = '2026-11-01';
	const properties = '---\r\ntags: [journal]\r\n---\r\n';
	const link = api.powerMapLink(date);
	assert.equal(link, '[🗺️ PowerMap](obsidian://pip-map?date=2026-11-01)');
	const oldLink = '[🗺️ Power Map](obsidian://power-you-map?date=2026-11-01)';
	const body = api.dayOverviewBlock(date).replaceAll('\n', '\r\n') + '\r\n\r\nMine noter\r\n' + link;
	assert.equal(api.migrateJournal(properties + link + '\r\n\r\n' + body, date), properties + body);
	assert.equal(api.migrateJournal(properties + oldLink + '\r\n\r\n' + body + oldLink, date), properties + body + oldLink);
	assert.equal(api.migrateJournal(properties + body, date), properties + body);
});

test('both older journal formats move without changing their content or file identity', async () => {
	for (const oldPath of ['pip/2026-11-01.md', 'pip/2026/11/2026-11-01.md']) {
	const { store, files, contents } = environment();
	const file = new api.TFile(oldPath);
	const text = '---\npower-you:\n  sleep: 8\n---\nMine egne ord\n';
	files.set(oldPath, file); contents.set(oldPath, text);
	const migrated = await store.ensure('2026-11-01');
	assert.equal(migrated, file);
	assert.equal(migrated.path, store.path('2026-11-01'));
	assert.equal(contents.get(migrated.path).replace(api.dayOverviewBlock('2026-11-01') + '\n\n', ''), text);
	assert.equal(files.has(oldPath), false);
	assert.equal(await store.ensure('2026-11-01'), migrated);
	}
});

test('existing journals and duplicate dates are never overwritten or merged', async () => {
	const { store, files, contents } = environment();
	const file = await store.ensure('2026-11-01');
	contents.set(file.path, 'Min journal med egne overskrifter');
	const oldPath = 'pip/2026-11-01.md';
	files.set(oldPath, new api.TFile(oldPath)); contents.set(oldPath, 'En anden note');
	assert.equal(await store.ensure('2026-11-01'), file);
	assert.equal(contents.get(file.path), api.dayOverviewBlock('2026-11-01') + '\n\nMin journal med egne overskrifter');
	assert.equal(contents.get(oldPath), 'En anden note');
});

test('path validation and a failed creation do not break later opens', async () => {
	const { store, files, opened } = environment();
	for (const path of ['../Notes', '.obsidian/Notes', '/outside', 'C:\\Notes', 'Notes?']) assert.throws(() => api.validateJournalFolder(path));
	assert.throws(() => store.path('2026-02-30'));
	files.set('pip/2026', new api.TFile('pip/2026'));
	await assert.rejects(store.ensure('2026-11-01'));
	files.delete('pip/2026');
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
	assert.equal(files.has('pip/2026/november/01. november - søndag.md'), true);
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
	for (const old of ['pip/Journal/2026/november/01. november - søndag.md', 'pip/Journal/2026/11/2026-11-01.md', 'pip/Journal/2026-11-01.md']) {
		const { store, files, contents } = environment();
		const file = new api.TFile(old);
		files.set(old, file); contents.set(old, '# Mine egne ord\n');
		assert.equal(store.dateForPath(old), '2026-11-01');
		const moved = await store.ensure('2026-11-01');
		assert.equal(moved, file);
		assert.equal(file.path, 'pip/2026/november/01. november - søndag.md');
		assert.equal(contents.get(file.path), api.dayOverviewBlock('2026-11-01') + '\n\n# Mine egne ord\n');
		assert.equal(files.has(old), false);
	}
});

test('day overview migration is idempotent and preserves frontmatter, line endings and todos', () => {
	const original = '---\r\ntags: [egen]\r\n---\r\n## Opgaver\r\n- [x] Bevar mig\r\n';
	const next = api.migrateJournal(original, '2026-12-31');
	assert.ok(next.startsWith('---\r\ntags: [egen]\r\n---\r\n```pip-day\r\n2026-12-31\r\n```'));
	assert.ok(next.endsWith('## Opgaver\r\n- [x] Bevar mig\r\n'));
	assert.equal(api.migrateJournal(next, '2026-12-31'), next);
	const broken = '---\ntags: [egen]\nMin tekst';
	assert.equal(api.migrateJournal(broken, '2026-12-31'), broken);
});

test('an open journal receives the overview through its editor and keeps unsaved text', async () => {
	const { store, files, contents, leaves } = environment();
	const file = new api.TFile(store.path('2026-11-01'));
	files.set(file.path, file); contents.set(file.path, 'Gemt tekst');
	let draft = '## Opgaver\n- [x] Ugemt opgave\n';
	const view = new api.MarkdownView(); view.file = file; view.getMode = () => 'source';
	view.editor = {
		getValue: () => draft, offsetToPos: offset => offset,
		replaceRange: (text, from, to) => { draft = draft.slice(0, from) + text + draft.slice(to); },
	};
	leaves.push({ view });
	await store.ensure('2026-11-01');
	assert.ok(draft.endsWith('## Opgaver\n- [x] Ugemt opgave\n'));
	assert.ok(draft.includes(api.dayOverviewBlock('2026-11-01')));
	assert.equal(contents.get(file.path), 'Gemt tekst');
	const first = draft;
	await store.ensure('2026-11-01');
	assert.equal(draft, first);
});

const date = '2026-12-21';
const empty = { gratitude: [], wins: [], improvements: [] };
const answers = { gratitude: ['Morgenkaffe', 'Solskin'], wins: ['En god tur'], improvements: ['Gå tidligere i seng'] };
const oldTemplate = [
	api.dayOverviewBlock(date), '', '## I dag er jeg taknemmelig for', '- Morgenkaffe', '- ', '- Solskin',
	'## Opgaver', '- [ ] ', '- [ ] ', '- [ ] ', '- [ ] Mad til i morgen?',
	'## Hvordan er det gået i dag?', '### Sejre', '- En god tur', '- ', '- ',
	'### Forbedringer', '- ', '- Gå tidligere i seng', '- ', '',
].join('\n');

test('pip opens and edits old journals in place without adding a second overview', () => {
	const legacy = text => text.replace('pip-day', 'power-you-day');
	const before = legacy(api.journalTemplate(date)) + 'Min note';
	const after = legacy(api.dayOverviewBlock(date, answers)) + '\n\nMin note';
	assert.equal(api.migrateJournal(before, date), before);
	assert.equal(api.replaceReflections(before, date, empty, answers), after);
	assert.equal(api.migrateJournal(after, date), after);
	assert.equal(api.migrateJournal(legacy(oldTemplate), date), legacy(api.dayOverviewBlock(date, answers)) + '\n\n');
	assert.throws(() => api.replaceReflections(before + '\n' + api.journalTemplate(date), date, empty, answers));
});

test('legacy answers move once into the journal block, retaining custom tasks, checked items and notes', () => {
	const header = '---\r\ntags: [egen]\r\n---\r\n';
	const custom = oldTemplate.replace('- [ ] Mad til', '- [x] Mad til').replace('- [ ] ', '- [ ] Hent pakke') + '\nMin note\n';
	const migrated = api.migrateJournal(header + custom.replaceAll('\n', '\r\n'), date);
	assert.ok(migrated.startsWith(header + api.dayOverviewBlock(date, answers).replaceAll('\n', '\r\n')));
	assert.ok(migrated.endsWith('## Opgaver\r\n- [ ] Hent pakke\r\n- [ ] \r\n- [ ] \r\n- [x] Mad til i morgen?\r\n\r\nMin note\r\n'));
	assert.equal(api.migrateJournal(migrated, date), migrated);
	assert.equal(api.migrateJournal(oldTemplate, date), api.dayOverviewBlock(date, answers) + '\n\n');
	const blank = oldTemplate.replace(/^- [^\[\n].*$/gm, '- ');
	assert.equal(api.migrateJournal(blank, date), api.journalTemplate(date));
	for (const custom of [oldTemplate.replace('- Solskin', '- Solskin\n  anden linje'), oldTemplate.replace('### Sejre', '### Min dag'), oldTemplate + '- Flere punkter']) {
		assert.equal(api.migrateJournal(custom, date), custom);
	}
});

test('round trip a single reflection without changing the note, frontmatter or neighbouring code', async () => {
	const { store, contents } = environment();
	const file = await store.ensure(date);
	const prefix = '---\r\ntags: [egen]\r\n---\r\nIntro\r\n';
	const suffix = '\r\n\r\nAndre noter\r\n```js\r\n123\r\n```\r\n';
	const note = data => prefix + api.dayOverviewBlock(date, data).replaceAll('\n', '\r\n') + suffix;
	contents.set(file.path, note(empty));
	const special = { ...answers, wins: ['```', '💙 [[En note]] & "citat"', '<a href="x">'] };
	await store.saveReflections(file.path, date, empty, special);
	assert.equal(contents.get(file.path), note(special));
	assert.deepEqual(api.readReflections(api.overviewSource(date, special), date), special);
	await assert.rejects(store.saveReflections(file.path, date, empty, answers), /ændret/);
	await assert.rejects(store.saveReflections(file.path, '2026-12-20', special, answers), /journal/);
	await assert.rejects(store.saveReflections(file.path, date, special, { ...answers, wins: ['tekst\n```'] }), /linje/);
	assert.equal(contents.get(file.path), note(special));
	await store.saveReflections(file.path, date, special, empty);
	assert.equal(contents.get(file.path), note(empty));
	for (const invalid of [note(empty) + api.dayOverviewBlock(date), note(empty).replace(date, date + '\nNoget andet'), 'Min tekst']) {
		assert.throws(() => api.replaceReflections(invalid, date, empty, answers));
	}
	assert.equal(api.readReflections(date + '\nUkendt indhold', date), null);
});

test('saving from Live Preview edits only the active journal block and preserves pending editor text', async () => {
	const { store, contents, leaves } = environment();
	const file = await store.ensure(date);
	let draft = api.journalTemplate(date) + 'Lige skrevet';
	const view = new api.MarkdownView(); view.file = file; view.getMode = () => 'source';
	view.editor = {
		getValue: () => draft, offsetToPos: offset => offset,
		replaceRange: (text, from, to) => { draft = draft.slice(0, from) + text + draft.slice(to); },
	};
	leaves.push({ view });
	await store.saveReflections(file.path, date, empty, answers);
	assert.equal(draft, api.dayOverviewBlock(date, answers) + '\n\nLige skrevet');
	assert.equal(contents.get(file.path), api.journalTemplate(date));
});

test('direct saves recognise an unmigrated template, blank source blocks and hand-written Markdown safely', async () => {
	const { store, contents } = environment();
	const file = await store.ensure(date);
	contents.set(file.path, oldTemplate);
	await assert.rejects(store.saveReflections(file.path, date, empty, answers), /pip/);
	assert.equal(contents.get(file.path), oldTemplate);
	const untouched = oldTemplate.replace(/^- [^\[\n].*$/gm, '- ');
	contents.set(file.path, untouched);
	await store.saveReflections(file.path, date, empty, answers);
	assert.equal(contents.get(file.path), api.dayOverviewBlock(date, answers) + '\n\n');
	for (const text of ['[[En note]]', '[x] En opgave', '[På nettet](https://example.org)']) {
		const custom = oldTemplate.replace('Morgenkaffe', text);
		assert.equal(api.migrateJournal(custom, date), custom);
	}
	const blank = '```pip-day\n```\n';
	assert.deepEqual(api.readReflections('', date), empty);
	assert.equal(api.replaceReflections(blank, date, empty, answers), api.dayOverviewBlock(date, answers) + '\n');
});

test('opening a journal moves only a caret inside its fenced overview and never changes the text', async () => {
	const changes = [], modes = [];
	let line = 2, source = false;
	let text = '# Note\n' + api.dayOverviewBlock(date, answers) + '\n\nMin tekst';
	const view = new api.MarkdownView();
	view.editor = {
		getValue: () => text,
		getCursor: () => ({ line, ch: 1 }),
		somethingSelected: () => false,
		offsetToPos: offset => ({ line: text.slice(0, offset).split('\n').length - 1 }),
		lastLine: () => text.split('\n').length - 1,
		setCursor: (to, ch) => changes.push([to, ch]),
	};
	view.getMode = () => 'source';
	view.getState = () => ({ source });
	view.leaf = { getViewState: () => ({ type: 'markdown', state: { file: 'Journal.md' } }), setViewState: async state => modes.push(state) };
	await api.revealOverview(view);
	assert.deepEqual(changes, [[text.split('\n').length - 2, 0]]);
	line = 0; await api.revealOverview(view);
	line = view.editor.lastLine(); await api.revealOverview(view);
	assert.equal(changes.length, 1);
	source = true; await api.revealOverview(view);
	assert.deepEqual(modes[0], { type: 'markdown', state: { mode: 'preview', file: 'Journal.md' } });
	source = false; text = api.dayOverviewBlock(date); line = 0;
	await api.revealOverview(view);
	assert.equal(modes.length, 2);
	text = '```js\n42\n```\n';
	await api.revealOverview(view);
	assert.equal(changes.length, 1);
	assert.equal(modes.length, 2);
});
