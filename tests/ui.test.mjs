import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

// Timer APIs supplied by Obsidian's browser host.
globalThis.window = { setTimeout, clearTimeout };

const host = `
export class MarkdownRenderChild {
	cleanups = [];
	constructor(containerEl) { this.containerEl = containerEl; }
	register(cleanup) { this.cleanups.push(cleanup); }
	registerDomEvent(element, type, callback) {
		element.events.set(type, callback);
		this.cleanups.push(() => element.events.delete(type));
	}
	unload() { this.cleanups.splice(0).forEach(cleanup => cleanup()); }
}
export class MarkdownView {}
`;
const built = await build({
	stdin: { contents: `export * from './src/ui/navigation'; export * from './src/data/dates'; export * from 'obsidian';`, resolveDir: process.cwd() },
	bundle: true, write: false, format: 'esm', platform: 'node',
	plugins: [{ name: 'ui-host', setup(builder) {
		builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'host' }));
		builder.onLoad({ filter: /.*/, namespace: 'host' }, () => ({ contents: host, loader: 'js' }));
	} }],
});
const api = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);

class Element {
	children = [];
	events = new Map();
	constructor(tag = 'div', options = {}, document) { this.nodeType = 1; this.tag = tag; this.text = options.text; this.cls = options.cls; this.attributes = options.attr ?? {}; this.ownerDocument = document; this.open = false; }
	createEl(tag, options) { const child = new Element(tag, options, this.ownerDocument); this.children.push(child); return child; }
	createDiv(options) { return this.createEl('div', options); }
	setAttribute(name, value) { this.attributes[name] = value; }
	contains(element) { return this === element || this.children.some(child => child.contains(element)); }
	all() { return this.children.flatMap(child => [child, ...child.all()]); }
	querySelectorAll(selector) { return this.all().filter(element => selector.includes(`.${element.cls}`)); }
	focus() { this.ownerDocument.activeElement = this; }
	fire(event, properties = {}) { this.events.get(event)?.({ target: this, preventDefault() {}, stopPropagation() {}, ...properties }); }
}

function panel(date = '2026-11-01', source = '') {
	const document = new Element('document');
	document.activeElement = null;
	const root = new Element('div', {}, document);
	const title = root.createEl('div', { cls: 'inline-title' });
	const view = new api.MarkdownView();
	view.containerEl = root;
	const leaf = { view };
	const pending = [], opened = [], errors = [], calendar = [];
	const plugin = {
		app: { workspace: { getLeavesOfType: () => [leaf] } },
		store: { dateForPath: () => date, open: async (date, pane) => { opened.push({ date, pane }); } },
		openPowerMap: async date => { calendar.push(date); },
		run(action) { pending.push(action().catch(error => errors.push(error))); },
	};
	const child = new api.JournalNavigation(root, plugin, 'journal.md', source);
	child.onload();
	return {
		root, child, opened, leaf, plugin, title, document, calendar,
		details: root.all().find(element => element.tag === 'details'),
		summary: root.all().find(element => element.tag === 'summary'),
		input: root.all().find(element => element.tag === 'input'),
		button: label => root.all().find(element => element.tag === 'button' && (element.text === label || element.attributes['aria-label'] === label)),
		flush: async (failed = false) => { await Promise.all(pending.splice(0)); assert.equal(errors.length > 0, failed); },
	};
}

test('journal controls contain only Danish date navigation and today', () => {
	const { root, input } = panel();
	assert.deepEqual(root.all().filter(element => element.tag === 'button').map(element => element.text), ['←', '→', 'I dag', 'Power Map']);
	assert.equal(input.attributes['aria-label'], 'Vælg dato');
	assert.equal(input.attributes.lang, 'da');
	assert.equal(input.value, '2026-11-01');
});

test('the picker and arrows open separate dates in the containing pane', async () => {
	const p = panel();
	p.button('Forrige dag').fire('click'); await p.flush();
	p.button('Næste dag').fire('click'); await p.flush();
	p.input.value = '2027-01-01'; p.input.fire('change'); await p.flush();
	assert.deepEqual(p.opened, [
		{ date: '2026-10-31', pane: p.leaf }, { date: '2026-11-02', pane: p.leaf }, { date: '2027-01-01', pane: p.leaf },
	]);
});

test('today is evaluated on each click and navigation listeners are cleaned up', async () => {
	const p = panel('2020-01-01');
	p.button('I dag').fire('click'); await p.flush();
	assert.equal(p.opened[0].date, api.today());
	p.child.unload();
	p.button('I dag').fire('click');
	assert.equal(p.opened.length, 1);
	assert.equal(p.input.events.size, 0);
});

test('invalid dates, date boundaries and failed opens keep the current journal selected', async () => {
	const p = panel();
	p.input.value = '2026-02-30'; p.input.fire('change'); await p.flush();
	assert.equal(p.opened.length, 0);
	assert.equal(p.input.value, '2026-11-01');
	p.plugin.store.open = async () => { throw new Error('Storage unavailable'); };
	p.input.value = '2026-11-02'; p.input.fire('change'); await p.flush(true);
	assert.equal(p.input.value, '2026-11-01');
	assert.equal(panel('0001-01-01').button('Forrige dag').disabled, true);
	assert.equal(panel('9999-12-31').button('Næste dag').disabled, true);
	const invalid = panel('2026-11-01', 'bad input');
	assert.equal(invalid.input, undefined);
	assert.match(invalid.root.all().find(element => element.tag === 'p').text, /Skriv en dato/);
});


test('date controls start collapsed and a click pins them open for touch or keyboard use', () => {
	const p = panel();
	assert.equal(p.details.open, false);
	assert.equal(p.summary.text, 'Dato');
	assert.equal(p.summary.attributes['aria-expanded'], 'false');
	p.summary.fire('click');
	assert.equal(p.details.open, true);
	assert.equal(p.summary.attributes['aria-expanded'], 'true');
	p.summary.fire('click');
	assert.equal(p.details.open, false);
	p.child.unload();
});

test('hovering the journal title opens controls, with time to cross into the panel', async () => {
	const p = panel();
	p.root.fire('pointerover', { target: p.title, pointerType: 'mouse' });
	assert.equal(p.details.open, true);
	p.root.fire('pointerout', { target: p.title, relatedTarget: p.root });
	assert.equal(p.details.open, true);
	p.details.fire('pointerenter');
	await new Promise(resolve => setTimeout(resolve, 280));
	assert.equal(p.details.open, true);
	p.details.fire('pointerleave');
	await new Promise(resolve => setTimeout(resolve, 280));
	assert.equal(p.details.open, false);
	p.child.unload();
});

test('focused date input stays open, Escape returns focus and outside clicks dismiss it', async () => {
	const p = panel();
	p.root.fire('focusin', { target: p.title });
	assert.equal(p.details.open, true);
	p.input.focus();
	p.root.fire('focusout', { target: p.title });
	await new Promise(resolve => setTimeout(resolve, 280));
	assert.equal(p.details.open, true);
	p.details.fire('keydown', { key: 'Escape', target: p.input });
	assert.equal(p.details.open, false);
	assert.equal(p.document.activeElement, p.summary);
	p.summary.fire('click');
	assert.equal(p.details.open, true);
	p.document.fire('pointerdown', { target: p.root });
	assert.equal(p.details.open, false);
	p.child.unload();
	assert.equal(p.root.events.size, 0);
	assert.equal(p.document.events.size, 0);
});


test('the journal opens Power Map at the journal date', async () => {
	const p = panel('2026-12-24');
	p.button('Power Map').fire('click');
	await p.flush();
	assert.deepEqual(p.calendar, ['2026-12-24']);
	assert.equal(p.opened.length, 0);
});
