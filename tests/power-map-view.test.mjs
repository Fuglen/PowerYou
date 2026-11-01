import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
globalThis.activeWindow = { crypto: webcrypto };
globalThis.window = { setTimeout, clearTimeout };
const host = `
export const modals = [];
export const notices = [];
export class Notice { constructor(message) { notices.push(message); } }
export class Component {
 cleanups = []; children = [];
 load() {}
 register(cleanup) { this.cleanups.push(cleanup); }
 registerEvent(ref) { this.register(() => ref.off?.()); }
 registerDomEvent(element, type, callback) { element.events.set(type, callback); this.register(() => element.events.delete(type)); }
 addChild(child) { this.children.push(child); child.load(); return child; }
 removeChild(child) { child.unload(); this.children = this.children.filter(item => item !== child); }
 unload() { this.children.splice(0).forEach(child => child.unload()); this.cleanups.splice(0).forEach(cleanup => cleanup()); }
}
export class ItemView extends Component {
 constructor(leaf) { super(); this.app = leaf.app; this.contentEl = leaf.container; }
 async setState() {}
}
export class Modal { constructor(app) { this.app = app; this.contentEl = app.modalContent?.(); } open() { modals.push(this); } close() { this.onClose?.(); } setTitle(title) { this.title = title; } }
export class Setting {
 constructor(parent) { this.el = parent.createDiv(); }
 setClass(cls) { this.el.addClass(cls); return this; }
 setName(name) { this.el.setText(name); return this; }
 addText(callback) {
  const inputEl = this.el.createEl('input', { type: 'text' });
  callback({ inputEl, setPlaceholder(value) { inputEl.placeholder = value; return this; }, setValue(value) { inputEl.value = value; return this; }, onChange(action) { inputEl.events.set('input', () => action(inputEl.value)); return this; } });
  return this;
 }
 addButton(callback) {
  const buttonEl = this.el.createEl('button');
  callback({ buttonEl, setButtonText(text) { buttonEl.setText(text); return this; }, setCta() { return this; }, setDisabled(value) { buttonEl.disabled = value; return this; }, onClick(action) { buttonEl.events.set('click', action); return this; } });
  return this;
 }
}
export function debounce(callback) { const fn = () => callback(); fn.cancel = () => {}; return fn; }
`;
const compiled = await build({
	stdin: { contents: `export * from './src/power-map/view'; export * from './src/power-map/model'; export * from './src/power-map/colors'; export * from './src/power-map/color-settings'; export * from 'obsidian';`, resolveDir: process.cwd() },
	bundle: true, write: false, platform: 'node', format: 'esm',
	plugins: [{ name: 'calendar-ui-host', setup(builder) {
		builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'host' }));
		builder.onLoad({ filter: /.*/, namespace: 'host' }, () => ({ contents: host, loader: 'js' }));
	} }],
});
const api = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
class Element {
	children = []; events = new Map(); classes = new Set(); value = '';
	style = { values: {}, setProperty(name, value) { this.values[name] = value; } };
	constructor(document, tag = 'div', options = {}) {
		this.ownerDocument = document; this.tag = tag; this.text = options.text ?? ''; this.attributes = options.attr ?? {};
		for (const cls of (typeof options === 'string' ? options : options.cls ?? '').split(' ')) if (cls) this.classes.add(cls);
	}
	createEl(tag, options) { const element = new Element(this.ownerDocument, tag, options); this.children.push(element); return element; }
	createDiv(options) { return this.createEl('div', options); }
	createSpan(options) { return this.createEl('span', options); }
	setText(text) { this.text = text; }
	setAttribute(name, value) { this.attributes[name] = value; }
	getAttribute(name) { return this.attributes[name] ?? null; }
	removeAttribute(name) { delete this.attributes[name]; }
	addClass(cls) { this.classes.add(cls); }
	toggleClass(cls, enabled) { if (enabled) this.classes.add(cls); else this.classes.delete(cls); }
	all() { return this.children.flatMap(child => [child, ...child.all()]); }
	contains(element) { return this === element || this.children.some(child => child.contains(element)); }
	querySelectorAll(selector) {
		return this.all().filter(element => selector.split(',').some(part => {
			const match = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(part.trim());
			return match && element.attributes[match[1]] !== undefined && (match[2] === undefined || element.attributes[match[1]] === match[2]);
		}));
	}
	querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
	focus() { this.ownerDocument.activeElement = this; }
	empty() { if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body; this.children = []; }
	fire(type, options = {}) { this.events.get(type)?.({ preventDefault() {}, shiftKey: false, ...options }); }
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
async function calendar() {
	api.modals.length = 0;
	const document = new Element(null, 'document');
	document.ownerDocument = document; document.body = new Element(document, 'body'); document.activeElement = document.body;
	const root = document.body.createDiv();
	const journals = [];
	const journalLeaf = {};
	const app = { modalContent: () => document.body.createDiv(), workspace: { requestSaveLayout() {}, getLeaf: () => journalLeaf } };
	const plugin = {
		settings: { rootFolder: 'PowerYou', mapColors: api.parseColors(api.DEFAULT_COLORS) },
		run(action) { void action().catch(error => api.notices.push(error.message)); },
		saveSettings: async settings => { plugin.settings = settings; },
		mapStore: { openMonth: async () => ({ version: 1, days: { '2026-11-01': { title: 'Ferie', color: 'green', events: [{ id: 'one', title: 'Middag', time: '18:00' }] } } }) },
		mapChanges: { on: () => ({}), trigger() {} },
		store: { open: async (date, leaf) => { journals.push({ date, leaf }); } },
	};
	const view = new api.PowerMapView({ app, container: root }, plugin);
	await view.setState({ date: '2026-11-01' }, {});
	await view.onOpen();
	return {
		root, document, view, plugin, journals, journalLeaf,
		day: date => root.querySelector(`[data-map-date="${date}"]`),
		button: label => root.all().find(element => element.tag === 'button' && element.attributes['aria-label'] === label),
	};
}

test('the month starts on Monday columns and days show a title plus timed appointments', async () => {
	const p = await calendar();
	assert.equal(p.root.all().filter(element => element.classes.has('py-map-blank')).length, 6);
	assert.equal(p.root.querySelectorAll('[data-map-date]').length, 30);
	assert.ok(p.day('2026-11-01').classes.has('py-map-color-green'));
	assert.ok(p.day('2026-11-01').all().some(element => element.text === 'Ferie'));
	assert.ok(p.day('2026-11-01').all().some(element => element.text === '18:00 Middag'));
	p.day('2026-11-01').fire('click');
	assert.equal(api.modals[0].date, '2026-11-01');
	await api.modals[0].openJournal();
	assert.deepEqual(p.journals, [{ date: '2026-11-01', leaf: p.journalLeaf }]);
	await p.view.onClose();
});

test('multiple taps and Shift-click select a range for one bulk edit', async () => {
	const p = await calendar();
	p.button('Markér flere dage').fire('click'); await flush();
	p.day('2026-11-03').fire('click');
	p.day('2026-11-06').fire('click', { shiftKey: true }); await flush();
	for (const date of ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']) assert.equal(p.day(date).attributes['aria-pressed'], 'true');
	p.button('Redigér markering').fire('click');
	assert.deepEqual([...api.modals[0].dates].sort(), ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']);
	assert.equal(p.journals.length, 0);
	await p.view.onClose();
});

test('mouse drag selects days without opening a day modal, and touch keeps tapping available', async () => {
	const p = await calendar();
	p.button('Markér flere dage').fire('click'); await flush();
	p.day('2026-11-10').fire('pointerdown', { pointerType: 'mouse', button: 0 });
	p.day('2026-11-13').fire('pointerenter');
	p.document.fire('pointerup');
	p.day('2026-11-13').fire('click');
	assert.equal(api.modals.length, 0);
	p.button('Redigér markering').fire('click');
	assert.equal(api.modals[0].dates.length, 4);
	p.day('2026-11-20').fire('pointerdown', { pointerType: 'touch', button: 0 });
	p.day('2026-11-20').fire('click');
	assert.equal(p.day('2026-11-20').attributes['aria-pressed'], 'true');
	await p.view.onClose();
	assert.equal(p.document.events.size, 0);
});

test('selection extends across months and arrow keys move keyboard focus', async () => {
	const p = await calendar();
	p.button('Markér flere dage').fire('click'); await flush();
	p.day('2026-11-30').fire('click');
	p.button('Næste måned').fire('click'); await flush();
	p.day('2026-12-02').fire('click', { shiftKey: true }); await flush();
	p.button('Redigér markering').fire('click');
	assert.deepEqual([...api.modals[0].dates].sort(), ['2026-11-30', '2026-12-01', '2026-12-02']);
	p.day('2026-12-02').fire('keydown', { key: 'ArrowRight' });
	assert.equal(p.document.activeElement, p.day('2026-12-03'));
	await p.view.onClose();
});


test('date and title share a header with the configured color and readable text', async () => {
	const p = await calendar();
	const green = p.plugin.settings.mapColors.find(color => color.id === 'green');
	green.name = 'Ferie / fri'; green.hex = '#000000'; green.hidden = true;
	p.plugin.settings.mapColors.find(color => color.id === 'blue').hidden = true;
	await p.view.setState({ date: '2026-11-01' }, {});
	const heading = p.day('2026-11-01').children.find(element => element.classes.has('py-map-day-heading'));
	assert.deepEqual(heading.children.map(element => element.text), ['1', 'Ferie']);
	assert.equal(heading.style.values['--py-map-color'], '#000000');
	assert.equal(heading.style.values['--py-map-text'], '#ffffff');
	assert.ok(p.root.all().some(element => element.text === 'Ferie / fri'));
	assert.equal(p.root.all().some(element => element.text === 'Blå'), false);
	p.day('2026-11-01').fire('click');
	const modal = api.modals[0]; modal.onOpen();
	const labels = modal.contentEl.all().filter(element => element.tag === 'button').map(element => element.text);
	assert.ok(labels.includes('Ferie / fri')); // A selected archived category remains understandable.
	assert.equal(labels.includes('Blå'), false);
	modal.close();
	await p.view.onClose();
});

test('palette editor saves changed meanings, custom colors and a new category with stable ids', async () => {
	const p = await calendar();
	p.button('Tilpas farver').fire('click');
	const modal = api.modals[0]; modal.onOpen();
	const red = modal.contentEl.all().find(element => element.classes.has('py-map-color-row') && element.children.some(child => child.value === 'Rød'));
	red.children[0].value = '#123456'; red.children[0].fire('input');
	red.children[1].value = 'TFB'; red.children[1].fire('input');
	red.children[2].fire('click');
	modal.contentEl.all().find(element => element.tag === 'button' && element.text === 'Tilføj farve').fire('click');
	const rows = modal.contentEl.all().filter(element => element.classes.has('py-map-color-row'));
	const added = rows[rows.length - 1];
	added.children[0].value = '#abcdef'; added.children[0].fire('input');
	added.children[1].value = 'Nyt projekt'; added.children[1].fire('input');
	modal.contentEl.all().find(element => element.tag === 'button' && element.text === 'Gem farver').fire('click');
	await flush();
	assert.deepEqual(p.plugin.settings.mapColors.find(color => color.id === 'red'), { id: 'red', name: 'TFB', hex: '#123456', hidden: true });
	assert.ok(p.plugin.settings.mapColors.some(color => color.name === 'Nyt projekt' && color.hex === '#abcdef' && color.id.startsWith('color-')));
	await p.view.onClose();
});
