import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
globalThis.activeWindow = { crypto: webcrypto };
const intervals = new Map();
globalThis.window = {
	setTimeout, clearTimeout,
	setInterval(callback, delay) { const id = setInterval(callback, delay); id.unref(); intervals.set(id, callback); return id; },
	clearInterval(id) { clearInterval(id); intervals.delete(id); },
	requestAnimationFrame: callback => setTimeout(callback, 0), cancelAnimationFrame: clearTimeout,
};
const host = `
export function setIcon() {}
export class MarkdownView {}
export class TFile { constructor(path) { this.path = path; } }
export function getFrontMatterInfo(text) {
 const parts = text.split('---');
 return { exists: parts.length >= 3 && !parts[0], frontmatter: parts[1] ?? '' };
}
export const normalizePath = value => value;
export class TFolder {}
export const modals = [];
export const menus = [];
export const requests = [];
export const quoteApi = { response: async () => ({ text: '[]' }) };
export function requestUrl(url) { requests.push(url); return quoteApi.response(); }
export function requireApiVersion() { return true; }
export class Menu {
 items = [];
 addItem(fill) {
  const item = {
   setTitle(title) { this.title = title; return this; },
   setIcon() { return this; }, setWarning() { return this; },
   onClick(action) { this.click = action; return this; },
  };
  fill(item); this.items.push(item); return this;
 }
 addSeparator() { return this; }
 showAtMouseEvent() { menus.push(this.items); }
}
export const notices = [];
export class Notice { constructor(message) { notices.push(message); } }
export class Component {
 cleanups = []; children = [];
 load() { this.onload?.(); }
 register(cleanup) { this.cleanups.push(cleanup); }
 registerEvent(ref) { this.register(() => ref.off?.()); }
 registerInterval(id) { this.register(() => window.clearInterval(id)); }
 registerDomEvent(element, type, callback) { element.events.set(type, callback); this.register(() => element.events.delete(type)); }
 addChild(child) { this.children.push(child); child.load(); return child; }
 removeChild(child) { child.unload(); this.children = this.children.filter(item => item !== child); }
 unload() { this.onunload?.(); this.children.splice(0).forEach(child => child.unload()); this.cleanups.splice(0).forEach(cleanup => cleanup()); }
}
export class MarkdownRenderChild extends Component { constructor(container) { super(); this.containerEl = container; } }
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
	stdin: { contents: `export * from './packages/obsidian-plugin/projects/work'; export * from './packages/obsidian-plugin/projects/settings'; export * from './packages/obsidian-plugin/projects/twitch'; export * from './packages/core/tracking/model'; export * from './packages/obsidian-plugin/tracking/view'; export * from './packages/obsidian-plugin/tracking/register'; export * from './packages/core/tasks/model'; export * from './packages/obsidian-plugin/power-map/view'; export * from './packages/core/power-map/model'; export * from './packages/obsidian-plugin/power-map/colors'; export * from './packages/obsidian-plugin/journal/day-overview'; export * from './packages/obsidian-plugin/tasks/view'; export * from './packages/obsidian-plugin/data/open-notes'; export * from './packages/obsidian-plugin/journal/reflection-panel'; export * from './packages/core/data/reflections'; export * from './packages/obsidian-plugin/journal/daily-quote'; export * from './packages/core/data/dates'; export * from 'obsidian';`, resolveDir: process.cwd() },
	bundle: true, write: false, platform: 'node', format: 'esm',
	plugins: [{ name: 'calendar-ui-host', setup(builder) {
		builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'host' }));
		builder.onLoad({ filter: /.*/, namespace: 'host' }, () => ({ contents: host, loader: 'js' }));
	} }],
});
const api = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
class Element {
	children = []; events = new Map(); classes = new Set(); value = '';
	scrollTop = 0; clientHeight = 1920;
	style = { values: {}, setProperty(name, value) { this.values[name] = value; } };
	constructor(document, tag = 'div', options = {}) {
		this.value = options.value ?? ''; this.ownerDocument = document; this.tag = tag; this.text = options.text ?? ''; this.attributes = options.attr ?? {};
		for (const cls of (typeof options === 'string' ? options : options.cls ?? '').split(' ')) if (cls) this.classes.add(cls);
	}
	createEl(tag, options) { const element = new Element(this.ownerDocument, tag, options); element.parent = this; this.children.push(element); return element; }
	setPointerCapture(pointer) { this.captured = pointer; }
	hasPointerCapture(pointer) { return this.captured === pointer; }
	releasePointerCapture() { this.captured = undefined; }
	get options() { return this.children; }
	get parentElement() { return this.parent; }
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
	closest(selector) {
		if (selector.split(', ').includes(this.tag) || (selector.startsWith('[') && this.attributes[selector.slice(1, -1)] !== undefined)) return this;
		return this.parent?.closest(selector) ?? null;
	}
	remove() { this.parent.children = this.parent.children.filter(item => item !== this); }
	fire(type, options = {}) { this.events.get(type)?.({ target: this, preventDefault() {}, stopPropagation() {}, shiftKey: false, ...options }); }
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
async function calendar(state = {}) {
	api.modals.length = 0;
	api.menus.length = 0;
	api.requests.length = 0;
	api.notices.length = 0;
	const document = new Element(null, 'document');
	document.ownerDocument = document; document.body = new Element(document, 'body'); document.activeElement = document.body;
	const root = document.body.createDiv();
	const journals = [];
	const highlights = [], visionSaves = [];
	const days = { '2026-11-01': { title: 'Ferie', color: 'green', events: [{ id: 'one', title: 'Middag', time: '18:00' }] } };
	const visions = new Map();
	let tasks = [], appointments = [];
	const listeners = new Map();
	const journalLeaf = {};
	const app = { modalContent: () => document.body.createDiv(), workspace: { requestSaveLayout() {}, getLeaf: () => journalLeaf } };
	const plugin = {
		app,
		settings: { rootFolder: 'pip', columns: api.parseColumns(api.defaultColumns), mapColors: api.parseColors(api.DEFAULT_COLORS) },
		run(action) { void action().catch(error => api.notices.push(error.message)); },
		saveSettings: async settings => { plugin.settings = settings; },
		mapStore: {
			read: async month => plugin.mapStore.openMonth(month),
			openMonth: async month => ({ version: 1, days: Object.fromEntries(Object.entries(days).filter(([date]) => date.startsWith(month))) }),
			saveDay: async (date, day) => { days[date] = structuredClone(day); },
			readTasks: async () => structuredClone(tasks),
			readSchedule: async () => ({ version: 1, tasks: await plugin.mapStore.readTasks(), appointments: structuredClone(appointments) }),
			saveTask: async (task, original) => {
				const next = tasks.filter(t => t.id !== original?.id);
				if (task) next.push(task);
				tasks = api.parseTasks({ version: 1, tasks: next }).tasks;
			},
			setTaskDone: async (original, date, done) => {
				const task = tasks.find(item => item.id === original.id);
				if (!date) return plugin.mapStore.saveTask({ ...task, done }, task);
				const completed = task.completed.filter(day => day !== date);
				if (done) completed.push(date);
				await plugin.mapStore.saveTask({ ...task, completed }, task);
			},
			saveEvent: async (date, event, original) => {
				if (event?.schedule || original?.schedule) {
					const next = appointments.filter(item => item.id !== original?.id);
					if (event) next.push(event);
					appointments = api.parseTasks({ version: 1, tasks, appointments: next }).appointments;
					return;
				}
				const day = days[date] ?? api.emptyDay();
				const events = day.events.filter(e => e.id !== original?.id);
				if (event) events.push(event);
				days[date] = api.parseDay({ ...day, events });
			},
			readYear: async year => ({ version: 1, visions: { ...visions.get(year) } }),
			saveHighlights: async (dates, patch) => {
				highlights.push({ dates: [...dates], patch: { ...patch } });
				for (const date of dates) days[date] = { ...(days[date] ?? api.emptyDay()), ...patch };
			},
			saveVision: async (year, color, text, original) => {
				visionSaves.push({ year, color, text, original });
				visions.set(year, { ...visions.get(year), [color]: text });
			},
		},
		mapChanges: {
			on: (event, action) => { listeners.set(action, event); return { off: () => listeners.delete(action) }; },
			trigger: (event, ...args) => { for (const [action, name] of [...listeners]) if (name === event) action(...args); },
		},
		store: { open: async (date, leaf) => { journals.push({ date, leaf }); } },
	};
	const view = new api.PowerMapView({ app, container: root }, plugin);
	await view.setState({ date: '2026-11-01', ...state }, {});
	await view.onOpen();
	return {
		root, document, view, plugin, journals, journalLeaf, days, highlights, visions, visionSaves,
		day: date => root.querySelector(`[data-map-date="${date}"]`),
		button: label => root.all().find(element => element.tag === 'button' && element.attributes['aria-label'] === label),
	};
}

const button = (parent, text) => parent.all().find(element => element.tag === 'button' && element.text === text);
async function openItem(p, date, title) {
	p.day(date).fire('click');
	const day = api.modals.at(-1);
	day.onOpen(); await flush();
	button(day.contentEl, title).fire('click');
	const modal = api.modals.at(-1);
	modal.onOpen();
	return modal;
}

test('the month starts on Monday columns and days show a title plus timed appointments', async () => {
	const p = await calendar();
	assert.equal(p.root.all().filter(element => element.classes.has('pip-map-blank')).length, 6);
	assert.equal(p.root.querySelectorAll('[data-map-date]').length, 30);
	assert.ok(p.day('2026-11-01').classes.has('pip-map-color-green'));
	assert.ok(p.day('2026-11-01').all().some(element => element.text === 'Ferie'));
	assert.ok(p.day('2026-11-01').all().some(element => element.text === '18:00 Middag'));
	p.day('2026-11-01').fire('click');
	assert.equal(api.modals[0].date, '2026-11-01');
	await api.modals[0].openJournal();
	assert.deepEqual(p.journals, [{ date: '2026-11-01', leaf: p.journalLeaf }]);
	await p.view.onClose();
});

test('journal timeline shows only scheduled items and keeps its scroll position', async () => {
	const p = await calendar();
	p.days['2026-11-01'].events.push(
		{ id: 'morning', title: '<b>Morgenmøde</b>', time: '08:30', endTime: '09:30', color: 'red' },
		{ id: 'anytime', title: 'Husk at ringe', time: '' },
		{ id: 'same-time', title: 'Samtidig aftale', time: '08:30' },
	);
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-01');
	overview.onload(); await flush();
	assert.ok(!root.all().some(element => element.text === 'søndag den 1. november 2026'));
	assert.match(button(root, 'Dagens overblik').attributes['aria-label'], /søndag den 1. november 2026/);
	let openedDate;
	p.plugin.openPowerMap = async date => { openedDate = date; };
	root.all().find(element => element.text === 'Dagens overblik').fire('click');
	assert.equal(openedDate, '2026-11-01');
	assert.equal(field(root, 'Dagens vigtigste').value, 'Ferie');
	assert.equal(root.all().filter(element => element.text === 'Ferie').length, 0);
	assert.deepEqual(root.all().filter(element => element.tag === 'time').map(element => element.text), ['08:30–09:30', '08:30 · uden sluttid', '18:00 · uden sluttid']);
	assert.deepEqual(root.all().filter(element => element.tag === 'ol' || element.attributes.role === 'list').map(element => element.attributes['aria-label']), ['Dagens aftaler']);
	assert.ok(!root.all().some(element => element.text === 'Husk at ringe'));
	assert.equal(button(root, 'Huskeliste').attributes['aria-label'], 'Huskeliste, 1 åben opgave');
	const card = root.querySelector('[data-day-event="morning"]');
	assert.equal(card.style.values['--pip-map-color'], '#e06666');
	assert.equal(card.style.values['--pip-event-start'], '510');
	assert.equal(card.style.values['--pip-event-duration'], '60');
	assert.equal(card.style.values['--pip-event-columns'], '2');
	assert.ok(card.attributes['aria-label'].includes('Rød'));
	assert.ok(card.children.some(element => element.text === '<b>Morgenmøde</b>'));
	assert.equal(root.all().filter(element => element.classes.has('pip-day-hour')).length, 24);
	const viewport = root.querySelector('[data-day-timeline]');
	await flush();
	assert.equal(viewport.scrollTop, 600); // One hour before the first appointment, at 80px/hour.
	viewport.scrollTop = 123;
	// The inline editor follows the latest title when it has no unsaved draft.
	p.days['2026-11-01'].title = 'Nyeste titel';
	p.plugin.settings.mapColors.find(color => color.id === 'red').hex = '#123456';
	p.plugin.settings.mapColors.find(color => color.id === 'red').name = 'Arbejde';
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(field(root, 'Dagens vigtigste').value, 'Nyeste titel');
	assert.ok(root.all().some(element => element.attributes['aria-label']?.includes('Arbejde')));
	assert.ok(root.all().some(element => element.style.values['--pip-map-color'] === '#123456'));
	await flush();
	assert.equal(root.querySelector('[data-day-timeline]').scrollTop, 123);
	const edit = field(root, 'Dagens vigtigste');
	overview.unload();
	assert.equal(edit.events.size, 0);
	assert.equal(intervals.size, 0);
	p.days['2026-11-01'].title = 'Efter lukning';
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(edit.value, 'Nyeste titel');
	await p.view.onClose();
});

test('the current-time line is visible only on today and its timer is cleaned up', async () => {
	const p = await calendar();
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, api.today());
	overview.onload(); await flush();
	const marker = root.all().find(element => element.classes.has('pip-day-now'));
	assert.equal(marker.hidden, false);
	assert.match(marker.attributes['aria-label'], /^Klokken er \d{2}:\d{2}$/);
	const now = new Date();
	assert.equal(marker.style.values['--pip-now-minute'], String(now.getHours() * 60 + now.getMinutes()));
	assert.equal(intervals.size, 1);
	for (const callback of intervals.values()) callback();
	overview.unload();
	assert.equal(intervals.size, 0);
	const historical = new api.DayOverview(root, p.plugin, '2000-01-01');
	historical.onload(); await flush();
	assert.equal(root.all().find(element => element.classes.has('pip-day-now')).hidden, true);
	historical.unload();
	assert.equal(intervals.size, 0);
	await p.view.onClose();
});

test('the day editor validates and saves start and end times for the timeline', async () => {
	const p = await calendar();
	const modal = await openItem(p, '2026-11-01', 'Middag');
	const start = modal.contentEl.querySelector('[aria-label="Aftalens starttid"]');
	const end = modal.contentEl.querySelector('[aria-label="Aftalens sluttid"]');
	const save = modal.contentEl.all().find(element => element.tag === 'button' && element.text === 'Gem');
	start.value = '20:30'; start.fire('input');
	end.value = '20:00'; end.fire('input');
	save.fire('click'); await flush();
	assert.ok(api.notices.some(message => message.includes('sluttid')));
	assert.equal(p.days['2026-11-01'].events[0].time, '18:00');
	end.value = '21:30'; end.fire('input');
	save.fire('click'); await flush();
	assert.equal(p.days['2026-11-01'].events[0].time, '20:30');
	assert.equal(p.days['2026-11-01'].events[0].endTime, '21:30');
	assert.equal(p.days['2026-11-01'].color, 'green');
	await p.view.onClose();
});

test('overview handles empty days, malformed dates, read errors and late reads after unload', async () => {
	const p = await calendar();
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-12-31');
	overview.onload(); await flush();
	assert.ok(root.all().some(element => element.text.startsWith('Ingen aftaler planlagt.')));
	assert.equal(p.journals.length, 0);
	p.plugin.mapStore.read = async () => { throw new Error('Kalenderdata er ugyldige'); };
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.ok(root.all().some(element => element.attributes.role === 'alert' && element.text === 'Kalenderdata er ugyldige'));
	let finish;
	p.plugin.mapStore.read = () => new Promise(resolve => { finish = resolve; });
	p.plugin.mapChanges.trigger('change');
	overview.unload();
	finish({ version: 1, days: { '2026-12-31': { ...api.emptyDay(), title: 'For sent' } } }); await flush();
	assert.equal(root.all().some(element => element.text === 'For sent'), false);
	const invalidRoot = p.document.body.createDiv();
	const invalid = new api.DayOverview(invalidRoot, p.plugin, '2026-02-30');
	invalid.onload();
	assert.ok(invalidRoot.all().some(element => element.attributes.role === 'alert'));
	invalid.unload();
	await p.view.onClose();
});

test('appointment colors can be edited and cleared without changing the day color', async () => {
	const p = await calendar();
	let modal = await openItem(p, '2026-11-01', 'Middag');
	let select = field(modal.contentEl, 'Aftalens farve');
	assert.equal(select.value, 'none');
	select.value = 'red'; select.fire('change');
	modal.contentEl.all().find(element => element.tag === 'button' && element.text === 'Gem').fire('click'); await flush();
	assert.equal(p.days['2026-11-01'].events[0].color, 'red');
	assert.equal(p.days['2026-11-01'].color, 'green');
	assert.ok(p.day('2026-11-01').all().some(element => element.classes.has('pip-map-event') && element.style.values['--pip-map-color'] === '#e06666'));
	p.plugin.settings.mapColors.find(color => color.id === 'red').hidden = true;
	modal = await openItem(p, '2026-11-01', 'Middag');
	select = field(modal.contentEl, 'Aftalens farve');
	assert.ok(select.children.some(element => element.text === 'Rød'));
	select.value = 'none'; select.fire('change');
	modal.contentEl.all().find(element => element.tag === 'button' && element.text === 'Gem').fire('click'); await flush();
	assert.equal(p.days['2026-11-01'].events[0].color, 'none');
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
	const heading = p.day('2026-11-01').children.find(element => element.classes.has('pip-map-day-heading'));
	assert.deepEqual(heading.children.map(element => element.text), ['1', 'Ferie']);
	assert.equal(heading.style.values['--pip-map-color'], '#000000');
	assert.equal(heading.style.values['--pip-map-text'], '#ffffff');
	assert.ok(p.root.all().some(element => element.text === 'Ferie / fri'));
	assert.equal(p.root.all().some(element => element.text === 'Blå'), false);
	p.day('2026-11-01').fire('click');
	const modal = api.modals[0]; modal.onOpen();
	field(modal.contentEl, 'Dagens farve – Ferie / fri').fire('click');
	const labels = modal.contentEl.all().filter(element => element.tag === 'button').map(element => element.text);
	assert.ok(labels.includes('Ferie / fri')); // A selected archived category remains understandable.
	assert.equal(labels.includes('Blå'), false);
	modal.close();
	await p.view.onClose();
});

function openLastModal() {
	const modal = api.modals.at(-1);
	modal.onOpen();
	return modal;
}

test('the project list edits and creates colors with stable ids, without asking for any integrations', async () => {
	const p = await calendar();
	p.button('Projekter').fire('click');
	const modal = openLastModal();
	const list = modal.contentEl;
	assert.equal(list.all().some(e => e.tag === 'input' || e.tag === 'select'), false);
	assert.equal(button(list, 'Tilføj integration'), undefined);
	field(list, 'Projekt Rød').fire('click');
	assert.equal(field(list, 'Forgejo-projekt'), null);
	assert.equal(field(list, 'Offentlig Twitch-kalender'), null);
	button(list, 'Redigér projekt').fire('click');
	const red = openLastModal().contentEl;
	fill(red, 'Farve', '#123456');
	fill(red, 'Projektnavn', 'TFB');
	field(red, 'Skjul i nye farvevalg').checked = true;
	button(red, 'Gem projekt').fire('click'); await flush();
	assert.deepEqual(p.plugin.settings.mapColors.find(color => color.id === 'red'), { id: 'red', name: 'TFB', hex: '#123456', hidden: true });
	assert.equal(field(list, 'Projekt TFB').attributes['aria-expanded'], 'true');
	button(list, 'Tilføj projekt').fire('click');
	const add = openLastModal().contentEl;
	assert.equal(field(add, 'Forgejo-projekt'), null);
	fill(add, 'Farve', '#abcdef');
	fill(add, 'Projektnavn', 'Nyt projekt');
	button(add, 'Gem projekt').fire('click'); await flush();
	assert.ok(p.plugin.settings.mapColors.some(color => color.name === 'Nyt projekt' && color.hex === '#abcdef' && color.id.startsWith('color-')));
	assert.equal(field(list, 'Projekt Nyt projekt').attributes['aria-expanded'], 'true');
	assert.equal(api.requests.length, 0);
	modal.close();
	await p.view.onClose();
});

test('the annual view shows twelve compact month grids, colors only, and keeps its mode', async () => {
	const p = await calendar({ mode: 'year' });
	assert.equal(p.root.querySelectorAll('[data-map-date]').length, 365);
	const months = p.root.all().filter(element => element.classes.has('pip-map-year-month'));
	assert.equal(months.length, 12);
	for (const month of months) {
		const weekdays = month.children.find(element => element.classes.has('pip-map-year-weekdays'));
		assert.deepEqual(weekdays.children.map(element => element.text), ['Uge', 'Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn']);
		const grid = month.children.find(element => element.classes.has('pip-map-year-days'));
		assert.equal(grid.children.length, 48);
	}
	const colored = p.day('2026-11-01');
	assert.equal(colored.style.values['--pip-map-color'], '#6aa84f');
	assert.equal(colored.all().some(element => element.text.includes('Ferie') || element.text.includes('Middag') || element.text.includes('aftaler')), false);
	assert.doesNotMatch(colored.attributes['aria-label'], /Ferie|Middag|aftaler/);
	assert.equal(p.view.getState().mode, 'year');
	p.button('Vis måned').fire('click'); await flush();
	assert.equal(p.root.querySelectorAll('[data-map-date]').length, 30);
	assert.equal(p.view.getState().mode, 'month');
	p.button('Vis år').fire('click'); await flush();
	assert.equal(p.root.querySelectorAll('[data-map-date]').length, 365);
	await p.view.setState({ date: '2024-02-01', mode: 'year' }, {});
	assert.equal(p.root.querySelectorAll('[data-map-date]').length, 366);
	assert.ok(p.day('2024-02-29'));
	assert.equal(p.day('2024-02-30'), null);
	await p.view.onClose();
});

test('week numbers have a separate gutter aligned with Monday in both views', async () => {
	const p = await calendar();
	for (const mode of ['month', 'year']) {
		await p.view.setState({ date: '2026-11-01', mode }, {});
		const grid = p.root.all().filter(el => el.classes.has(mode === 'month' ? 'pip-map-grid' : 'pip-map-year-days'))[mode === 'month' ? 0 : 10];
		assert.deepEqual(grid.children.filter(el => el.classes.has('pip-map-week-number')).map(el => el.text), ['44','45','46','47','48','49']);
		assert.equal(grid.children[9], p.day('2026-11-02'));
		for (const day of p.root.querySelectorAll('[data-map-date]')) {
			assert.ok(!day.all().some(element => element.classes.has('pip-map-week-number')));
			assert.match(day.attributes['aria-label'], /, uge \d+/);
		}
		assert.match(p.day('2026-11-02').attributes['aria-label'], /, uge 45\b/);
		assert.match(p.day('2026-11-08').attributes['aria-label'], /, uge 45\b/);
	}
	await p.view.setState({ date: '2025-12-01', mode: 'year' }, {});
	assert.match(p.day('2025-12-29').attributes['aria-label'], /, uge 1\b/);
	await p.view.onClose();
});

test('annual coloring and clearing change only the color, including selections across months', async () => {
	const p = await calendar({ mode: 'year' });
	const before = structuredClone(p.days['2026-11-01']);
	p.day('2026-11-01').fire('click'); await flush();
	assert.equal(p.highlights.length, 0); // Choose a project before painting.
	assert.equal(api.modals.length, 0);
	p.button('Farvelæg med Rød').fire('click'); await flush();
	p.day('2026-11-01').fire('click'); await flush();
	assert.deepEqual(p.highlights.at(-1), { dates: ['2026-11-01'], patch: { color: 'red' } });
	assert.deepEqual(p.days['2026-11-01'], { ...before, color: 'red' });
	p.button('Fjern farve').fire('click'); await flush();
	p.day('2026-11-01').fire('click'); await flush();
	assert.deepEqual(p.highlights.at(-1), { dates: ['2026-11-01'], patch: { color: 'none' } });
	assert.deepEqual(p.days['2026-11-01'], { ...before, color: 'none' });
	p.button('Farvelæg med Blå').fire('click'); await flush();
	p.button('Markér flere dage').fire('click'); await flush();
	p.day('2026-11-30').fire('click');
	p.day('2026-12-02').fire('click', { shiftKey: true }); await flush();
	for (const date of ['2026-11-30', '2026-12-01', '2026-12-02']) assert.equal(p.day(date).attributes['aria-pressed'], 'true');
	p.button('Farvelæg markering').fire('click'); await flush();
	assert.deepEqual(p.highlights.at(-1), { dates: ['2026-11-30', '2026-12-01', '2026-12-02'], patch: { color: 'blue' } });
	assert.equal(api.modals.length, 0);
	assert.equal(p.journals.length, 0);
	await p.view.onClose();
});

test('annual keyboard navigation follows each month grid and year navigation validates its bounds', async () => {
	const p = await calendar({ mode: 'year' });
	p.day('2026-11-02').fire('keydown', { key: 'ArrowDown' });
	assert.equal(p.document.activeElement, p.day('2026-11-09'));
	p.day('2026-11-09').fire('keydown', { key: 'ArrowUp' });
	assert.equal(p.document.activeElement, p.day('2026-11-02'));
	p.day('2026-11-02').fire('keydown', { key: 'ArrowRight' });
	assert.equal(p.document.activeElement, p.day('2026-11-03'));
	p.day('2026-11-03').fire('keydown', { key: 'ArrowLeft' });
	assert.equal(p.document.activeElement, p.day('2026-11-02'));
	p.button('Næste år').fire('click'); await flush();
	assert.ok(p.day('2027-01-01'));
	p.button('Forrige år').fire('click'); await flush();
	assert.ok(p.day('2026-01-01'));
	await p.view.setState({ date: '0001-01-01', mode: 'year' }, {});
	assert.equal(p.button('Forrige år').disabled, true);
	await p.view.setState({ date: '9999-12-31', mode: 'year' }, {});
	assert.equal(p.button('Næste år').disabled, true);
	await p.view.onClose();
});

test('annual vision drafts survive calendar refresh and navigation, and save per year and project', async () => {
	const p = await calendar({ mode: 'year' });
	const vision = color => p.root.querySelector(`[data-map-vision="${color}"]`);
	assert.equal(p.root.querySelectorAll('[data-map-vision]').length, 7);
	vision('green').value = 'Færdiggør mit projekt'; vision('green').fire('input');
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(vision('green').value, 'Færdiggør mit projekt');
	p.button('Næste år').fire('click'); await flush();
	assert.equal(vision('green').value, '');
	vision('green').value = 'Næste års vision'; vision('green').fire('input');
	p.button('Gem årlig vision for Grøn').fire('click'); await flush();
	assert.deepEqual(p.visionSaves.at(-1), { year: '2027', color: 'green', text: 'Næste års vision', original: '' });
	p.button('Forrige år').fire('click'); await flush();
	assert.equal(vision('green').value, 'Færdiggør mit projekt');
	p.button('Gem årlig vision for Grøn').fire('click'); await flush();
	assert.deepEqual(p.visionSaves.at(-1), { year: '2026', color: 'green', text: 'Færdiggør mit projekt', original: '' });
	assert.equal(vision('blue').value, '');
	assert.equal(p.visions.get('2027').green, 'Næste års vision');
	assert.equal(p.visions.get('2026').green, 'Færdiggør mit projekt');
	await p.view.onClose();
});

test('annual vision drafts stay with their root folder when the calendar store changes', async () => {
	const p = await calendar({ mode: 'year' });
	const vision = () => p.root.querySelector('[data-map-vision="blue"]');
	const originalStore = p.plugin.mapStore;
	vision().value = 'Kladde i den første mappe'; vision().fire('input');
	p.plugin.settings.rootFolder = 'Andre noter';
	p.plugin.mapStore = { ...originalStore, readYear: async () => ({ version: 1, visions: { blue: 'Vision i den anden mappe' } }) };
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(vision().value, 'Vision i den anden mappe');
	vision().value = 'Kladde i den anden mappe'; vision().fire('input');
	p.plugin.settings.rootFolder = 'pip';
	p.plugin.mapStore = originalStore;
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(vision().value, 'Kladde i den første mappe');
	assert.equal(p.visionSaves.length, 0);
	await p.view.onClose();
});

test('a rejected vision save preserves the draft and can reload the latest saved text before retrying', async () => {
	const p = await calendar({ mode: 'year' });
	const vision = () => p.root.querySelector('[data-map-vision="blue"]');
	const saveVision = p.plugin.mapStore.saveVision;
	let reject = true;
	p.plugin.mapStore.saveVision = async (...args) => {
		if (reject) { reject = false; throw new Error('Visionen er ændret et andet sted.'); }
		await saveVision(...args);
	};
	vision().value = 'Min usendte vision'; vision().fire('input');
	p.visions.set('2026', { blue: 'Vision gemt et andet sted' });
	p.button('Gem årlig vision for Blå').fire('click'); await flush();
	assert.equal(vision().value, 'Min usendte vision');
	assert.ok(api.notices.includes('Visionen er ændret et andet sted.'));
	const reload = p.button('Hent gemt vision for Blå');
	assert.ok(reload);
	assert.equal(reload.hidden, false);
	reload.fire('click'); await flush();
	assert.equal(vision().value, 'Vision gemt et andet sted');
	assert.equal(p.visionSaves.length, 0);
	vision().value = 'Opdateret efter genindlæsning'; vision().fire('input');
	p.button('Gem årlig vision for Blå').fire('click'); await flush();
	assert.deepEqual(p.visionSaves.at(-1), {
		year: '2026', color: 'blue', text: 'Opdateret efter genindlæsning', original: 'Vision gemt et andet sted',
	});
	await p.view.onClose();
});

const field = (root, label) => root.querySelector(`[aria-label="${label}"]`);
const fill = (root, label, value, type = 'input') => {
	const input = field(root, label);
	input.value = value;
	input.fire(type);
};

test('journal and Map share creation, navigation links, checkmarks, skips and series deletion', async () => {
	const p = await calendar();
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-01');
	overview.onload(); await flush();
	button(root, 'Opret').fire('click');
	const modal = api.modals.at(-1); modal.onOpen();
	const form = modal.contentEl;
	assert.equal(button(form, 'Aftale').attributes['aria-pressed'], 'true');
	assert.equal(field(form, 'Dato').value, '2026-11-01');
	fill(form, 'Titel', 'Hent kaffe');
	button(form, 'Opgave').fire('click');
	assert.equal(field(form, 'Opgavens tidspunkt').value, '');
	fill(form, 'Gentagelse', 'weekly', 'change');
	assert.ok(form.all().some(el => el.text === 'Hver søndag'));
	fill(form, 'Lokation eller mødelink', 'Søvej 1 & 2, Køge');
	button(form, 'Gem').fire('click'); await flush();
	assert.equal(button(root, 'Huskeliste').attributes['aria-pressed'], 'true');
	assert.ok(button(root, 'Hent kaffe'));
	assert.equal(root.querySelector('[data-day-timeline]'), null);
	const route = new URL(root.all().find(el => el.tag === 'a').attributes.href);
	assert.equal(route.origin + route.pathname, 'https://www.google.com/maps/dir/');
	assert.equal(route.searchParams.get('destination'), 'Søvej 1 & 2, Køge');
	assert.equal(route.searchParams.get('dir_action'), 'navigate');
	assert.match(p.day('2026-11-08').attributes['aria-label'], /1 åb/);
	assert.doesNotMatch(p.day('2026-11-02').attributes['aria-label'], /opgave/);
	const check = field(root, 'Udført: Hent kaffe');
	check.checked = true; check.fire('change'); await flush();
	assert.ok(root.all().some(el => el.text === '1 af 1 udført'));
	assert.doesNotMatch(p.day('2026-11-01').attributes['aria-label'], /opgave/);
	assert.deepEqual((await p.plugin.mapStore.readTasks())[0].completed, ['2026-11-01']);
	button(root, 'Tidslinje').fire('click'); await flush();
	assert.equal(button(root, 'Hent kaffe'), undefined);
	p.day('2026-11-08').fire('click');
	const day = api.modals.at(-1); day.onOpen(); await flush();
	button(day.contentEl, 'Huskeliste').fire('click'); await flush();
	assert.equal(field(day.contentEl, 'Udført: Hent kaffe').checked, false);
	button(day.contentEl, 'Hent kaffe').fire('click');
	const edit = api.modals.at(-1); edit.onOpen();
	button(edit.contentEl, 'Slet').fire('click');
	button(edit.contentEl, 'Kun denne dag').fire('click'); await flush();
	assert.equal(button(day.contentEl, 'Hent kaffe'), undefined);
	assert.match(p.day('2026-11-15').attributes['aria-label'], /1 åb/);
	button(root, 'Huskeliste').fire('click'); await flush();
	assert.equal(field(root, 'Udført: Hent kaffe').checked, true);
	button(root, 'Hent kaffe').fire('click');
	const remove = api.modals.at(-1); remove.onOpen();
	button(remove.contentEl, 'Slet').fire('click');
	button(remove.contentEl, 'Slet hele serien').fire('click'); await flush();
	assert.deepEqual(await p.plugin.mapStore.readTasks(), []);
	assert.equal(button(root, 'Hent kaffe'), undefined);
	day.close(); overview.unload(); await p.view.onClose();
});

test('a scheduled task created in Map appears on both tabs, and a meeting link opens directly', async () => {
	const p = await calendar();
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-01');
	overview.onload(); await flush();
	p.day('2026-11-01').fire('click');
	const day = api.modals.at(-1); day.onOpen(); await flush();
	button(day.contentEl, 'Huskeliste').fire('click'); await flush();
	button(day.contentEl, 'Opret').fire('click');
	const modal = api.modals.at(-1); modal.onOpen();
	const form = modal.contentEl;
	assert.equal(button(form, 'Opgave').attributes['aria-pressed'], 'true');
	fill(form, 'Titel', 'Ring til Anne');
	button(form, 'Tilføj tidspunkt').fire('click');
	fill(form, 'Opgavens tidspunkt', '13:00');
	fill(form, 'Lokation eller mødelink', 'javascript:alert(1)');
	button(form, 'Gem').fire('click'); await flush();
	assert.equal(form.all().some(el => el.tag === 'a'), false);
	assert.deepEqual(await p.plugin.mapStore.readTasks(), []);
	fill(form, 'Lokation eller mødelink', 'https://example.org/call?room=abc');
	button(form, 'Gem').fire('click'); await flush();
	assert.equal(root.all().find(el => el.tag === 'a').attributes.href, 'https://example.org/call?room=abc');
	assert.ok(button(root, 'Ring til Anne'));
	assert.ok(button(day.contentEl, 'Ring til Anne'));
	const check = field(root, 'Udført: Ring til Anne');
	check.checked = true; check.fire('change'); await flush();
	assert.equal(field(day.contentEl, 'Udført: Ring til Anne').checked, true);
	button(day.contentEl, 'Aftaler').fire('click'); await flush();
	button(day.contentEl, 'Middag').fire('click');
	const edit = api.modals.at(-1); edit.onOpen();
	fill(edit.contentEl, 'Lokation eller mødelink', 'Banegårdspladsen 1, Aarhus');
	button(edit.contentEl, 'Gem').fire('click'); await flush();
	assert.match(root.querySelector('[data-day-event="one"]').all().find(el => el.tag === 'a').attributes.href, /google\.com\/maps/);
	day.close(); overview.unload(); await p.view.onClose();
});

test('legacy untimed appointments remain accessible and can be completed without conversion', async () => {
	const p = await calendar();
	p.days['2026-11-01'].events.push({ id: 'legacy', title: 'Ring til Ole', time: '', color: 'blue' });
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-01');
	overview.onload(); await flush();
	const viewport = root.querySelector('[data-day-timeline]');
	await flush(); viewport.scrollTop = 73;
	button(root, 'Huskeliste').fire('click'); await flush();
	assert.equal(intervals.size, 0);
	const check = field(root, 'Udført: Ring til Ole');
	check.checked = true; check.fire('change'); await flush();
	assert.deepEqual(p.days['2026-11-01'].events.at(-1), { id: 'legacy', title: 'Ring til Ole', time: '', color: 'blue', done: true });
	assert.deepEqual(await p.plugin.mapStore.readTasks(), []);
	button(root, 'Tidslinje').fire('click'); await flush(); await flush();
	assert.equal(root.querySelector('[data-day-timeline]').scrollTop, 73);
	assert.equal(button(root, 'Ring til Ole'), undefined);
	overview.unload(); await p.view.onClose();
});

test('a broken task list leaves the timeline available and recovers when fixed', async () => {
	const p = await calendar();
	const readTasks = p.plugin.mapStore.readTasks;
	p.plugin.mapStore.readTasks = async () => { throw new Error('Ugyldig huskeliste'); };
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-01');
	overview.onload(); await flush();
	assert.equal(root.querySelector('[role="alert"]').text, 'Ugyldig huskeliste');
	assert.ok(button(root, 'Middag'));
	p.plugin.mapStore.readTasks = readTasks;
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(root.querySelector('[role="alert"]'), null);
	assert.ok(button(root, 'Middag'));
	overview.unload(); await p.view.onClose();
});

test('saving the highlight keeps new appointments created while the day window is open', async () => {
	const p = await calendar();
	p.day('2026-11-02').fire('click');
	const day = api.modals.at(-1); day.onOpen(); await flush();
	fill(day.contentEl, 'Dagens vigtigste', 'Kursus');
	button(day.contentEl, 'Opret').fire('click');
	const create = api.modals.at(-1); create.onOpen();
	fill(create.contentEl, 'Titel', 'Morgenmad');
	button(create.contentEl, 'Tilføj tidspunkt').fire('click');
	fill(create.contentEl, 'Aftalens starttid', '08:00');
	fill(create.contentEl, 'Lokation eller mødelink', 'https://maps.app.goo.gl/example');
	button(create.contentEl, 'Gem').fire('click'); await flush();
	assert.equal(day.contentEl.all().find(el => el.tag === 'a').attributes['aria-label'], 'Åbn i Google Maps');
	field(day.contentEl, 'Gem dagens vigtigste').fire('click'); await flush();
	assert.equal(p.days['2026-11-02'].title, 'Kursus');
	assert.equal(p.days['2026-11-02'].events[0].title, 'Morgenmad');
	await p.view.onClose();
});

const choose = title => api.menus.at(-1).find(item => item.title === title).click();

test('date menus open the correct journal, list and creation form without selecting or painting', async () => {
	const p = await calendar();
	p.day('2026-11-02').fire('contextmenu');
	assert.equal(p.journals.length, 0);
	choose('Åbn PowerJournal');
	assert.deepEqual(p.journals, [{ date: '2026-11-02', leaf: p.journalLeaf }]);
	p.button('Markér flere dage').fire('click'); await flush();
	p.day('2026-11-03').fire('click');
	p.day('2026-11-02').fire('contextmenu');
	choose('Vis huskeliste');
	const day = api.modals.at(-1); day.onOpen(); await flush();
	assert.equal(button(day.contentEl, 'Huskeliste').attributes['aria-pressed'], 'true');
	assert.equal(p.day('2026-11-03').attributes['aria-pressed'], 'true');
	assert.equal(p.day('2026-11-02').attributes['aria-pressed'], 'false');
	day.close();
	p.button('Markér flere dage').fire('click'); await flush();
	p.button('Vis år').fire('click'); await flush();
	p.button('Farvelæg med Rød').fire('click');
	p.day('2026-12-31').fire('contextmenu');
	choose('Opret opgave');
	const form = api.modals.at(-1); form.onOpen();
	assert.equal(field(form.contentEl, 'Dato').value, '2026-12-31');
	assert.equal(field(form.contentEl, 'Opgavens tidspunkt').value, '');
	assert.deepEqual(p.highlights, []);
	form.close(); await p.view.onClose();
});

test('the timeline uses the pointed quarter hour even when scrolled and preserves link menus', async () => {
	const p = await calendar();
	p.days['2026-11-01'].events[0].location = 'https://example.org/call';
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-01');
	overview.onload(); await flush();
	const viewport = root.querySelector('[data-day-timeline]');
	const canvas = viewport.children[0];
	canvas.getBoundingClientRect = () => ({ top: -600, height: 1920 });
	viewport.fire('contextmenu', { clientY: 165, target: canvas });
	choose('Opret opgave kl. 09:30');
	const modal = api.modals.at(-1); modal.onOpen();
	assert.equal(field(modal.contentEl, 'Opgavens tidspunkt').value, '09:30');
	button(modal.contentEl, 'Aftale').fire('click');
	assert.equal(field(modal.contentEl, 'Aftalens starttid').value, '09:30');
	modal.close();
	const card = root.querySelector('[data-day-event="one"]');
	const target = card.all().find(el => el.tag === 'a').children[0];
	card.fire('contextmenu', { target });
	viewport.fire('contextmenu', { target, clientY: 165 });
	assert.equal(api.menus.length, 1);
	card.fire('contextmenu');
	choose('Slet…');
	const confirmation = api.modals.at(-1); confirmation.onOpen();
	assert.equal(p.days['2026-11-01'].events.length, 1);
	button(confirmation.contentEl, 'Fortryd').fire('click');
	assert.equal(p.days['2026-11-01'].events.length, 1);
	overview.unload();
	assert.equal(viewport.events.size, 0);
	await p.view.onClose();
});

test('right-clicking an appointment in the month creates an editable copy with a fresh identity', async () => {
	const p = await calendar();
	const day = p.day('2026-11-01');
	day.querySelector('[data-map-event="one"]').fire('contextmenu');
	choose('Lav en kopi');
	const form = api.modals.at(-1); form.onOpen();
	assert.equal(field(form.contentEl, 'Titel').value, 'Middag');
	assert.equal(field(form.contentEl, 'Aftalens starttid').value, '18:00');
	assert.equal(p.days['2026-11-02'], undefined);
	fill(form.contentEl, 'Dato', '2026-11-02', 'change');
	button(form.contentEl, 'Gem').fire('click'); await flush();
	assert.notEqual(p.days['2026-11-02'].events[0].id, 'one');
	assert.equal(p.days['2026-11-01'].events.length, 1);
	await p.view.onClose();
});

test('copying a series uses the selected occurrence without repeating or carrying over checkmarks', async () => {
	const p = await calendar();
	const original = { id: 'a', title: 'Ring', repeat: 'daily', start: '2026-10-25', time: '', completed: ['2026-11-01'] };
	await p.plugin.mapStore.saveTask(original);
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-01');
	overview.onload(); await flush();
	button(root, 'Huskeliste').fire('click'); await flush();
	root.all().find(el => el.classes.has('pip-task')).fire('contextmenu');
	choose('Kopiér som enkeltopgave');
	const form = api.modals.at(-1); form.onOpen();
	button(form.contentEl, 'Gem').fire('click'); await flush();
	const [first, copy] = await p.plugin.mapStore.readTasks();
	assert.deepEqual(first, original);
	assert.notEqual(copy.id, first.id);
	assert.equal(copy.start, '2026-11-01');
	assert.equal(copy.repeat, 'once');
	assert.deepEqual(copy.completed, []);
	overview.unload(); await p.view.onClose();
});

test('quotes are opt-in, shared across views, cached locally and rendered only as text in today’s journal', async () => {
	const p = await calendar();
	const cache = new Map();
	p.plugin.app.loadLocalStorage = key => cache.get(key);
	p.plugin.app.saveLocalStorage = (key, value) => cache.set(key, value);
	p.plugin.quotes = new api.DailyQuote();
	api.quoteApi.response = async () => ({ text: JSON.stringify([{ q: '<i>En tanke</i>', a: 'Test', h: '<img>' }]) });
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, api.today());
	overview.onload(); await flush();
	assert.deepEqual(api.requests, []);
	p.plugin.settings.dailyQuote = true;
	const old = new api.DayOverview(p.document.body.createDiv(), p.plugin, '2000-01-01');
	old.onload(); await flush();
	assert.deepEqual(api.requests, []);
	p.plugin.mapChanges.trigger('quote-change');
	const another = new api.DayOverview(p.document.body.createDiv(), p.plugin, api.today());
	another.onload(); await flush();
	assert.deepEqual(api.requests, ['https://zenquotes.io/api/today']);
	assert.equal(root.all().find(el => el.tag === 'em').text, '“<i>En tanke</i>”');
	assert.equal(root.all().find(el => el.text === 'ZenQuotes').attributes.href, 'https://zenquotes.io/');
	assert.equal(root.all().some(el => el.tag === 'img'), false);
	assert.equal((await new api.DailyQuote().get(p.plugin.app, api.today())).a, 'Test');
	assert.equal(api.requests.length, 1);
	p.plugin.settings.dailyQuote = false;
	p.plugin.mapChanges.trigger('quote-change'); await flush();
	assert.equal(root.all().some(el => el.tag === 'em'), false);
	overview.unload(); old.unload(); another.unload(); await p.view.onClose();
});

test('an offline, invalid or late quote never prevents normal use of the journal', async () => {
	const p = await calendar();
	p.plugin.app.loadLocalStorage = () => null;
	p.plugin.settings.dailyQuote = true;
	for (const text of ['oops', '[]', '[{"q":"No author"}]']) {
		api.quoteApi.response = async () => ({ text });
		assert.equal(await new api.DailyQuote().get(p.plugin.app, api.today()), undefined);
	}
	api.quoteApi.response = async () => { throw new Error('Offline'); };
	assert.equal(await new api.DailyQuote().get(p.plugin.app, api.today()), undefined);
	let finish;
	api.quoteApi.response = () => new Promise(resolve => { finish = resolve; });
	p.plugin.app.saveLocalStorage = () => {};
	p.plugin.quotes = new api.DailyQuote();
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, api.today());
	overview.onload(); await flush();
	assert.ok(root.querySelector('[data-day-timeline]'));
	overview.unload();
	finish({ text: '[{"q":"Late","a":"Test"}]' }); await flush();
	assert.equal(root.all().some(el => el.tag === 'em'), false);
	await p.view.onClose();
});

test('the day title is a single editor with a colour button and stale edits are never overwritten', async () => {
	const p = await calendar();
	const date = '2026-11-01';
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, date);
	overview.load(); await flush();
	for (const container of [root, (() => {
		p.day(date).fire('click');
		const modal = api.modals.at(-1); modal.onOpen(); return modal.contentEl;
	})()]) {
		assert.equal(container.all().filter(el => el.value === 'Ferie' || el.text === 'Ferie').length, 1);
		const swatch = field(container, 'Dagens farve – Grøn');
		assert.equal(swatch.attributes['aria-expanded'], 'false');
		assert.equal(button(container, 'Blå'), undefined);
		swatch.fire('click');
		assert.equal(p.document.activeElement, button(container, 'Grøn'));
		button(container, 'Blå').fire('click');
		assert.equal(swatch.attributes['aria-expanded'], 'false');
		assert.equal(swatch.style.values['--pip-map-color'], '#6d9eeb');
		assert.equal(field(container, 'Gem dagens vigtigste').hidden, false);
	}
	fill(root, 'Dagens vigtigste', 'Familiebesøg');
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(field(root, 'Dagens vigtigste').value, 'Familiebesøg');
	field(root, 'Dagens vigtigste').fire('keydown', { key: 'Enter' }); await flush();
	assert.equal(p.days[date].color, 'blue');
	assert.equal(p.days[date].title, 'Familiebesøg');
	assert.equal(p.days[date].events[0].title, 'Middag');
	const stale = api.modals.at(-1);
	field(stale.contentEl, 'Gem dagens vigtigste').fire('click'); await flush();
	assert.match(api.notices.at(-1), /ændret et andet sted/);
	assert.equal(p.days[date].title, 'Familiebesøg');
	stale.close(); overview.unload(); await p.view.onClose();
});

function journal(p, date = api.today()) {
	const path = 'pip/' + date + '.md';
	let entries = { gratitude: [], wins: [], improvements: [] };
	const saved = [];
	const storage = new Map();
	p.plugin.reflectionSession = new api.ReflectionSession();
	p.plugin.app.loadLocalStorage = key => storage.get(key);
	p.plugin.app.saveLocalStorage = (key, value) => storage.set(key, value);
	p.plugin.store.dateForPath = file => file === path ? date : null;
	p.plugin.store.saveReflections = async (target, key, original, next) => {
		assert.equal(target, path); assert.equal(key, date); assert.deepEqual(original, entries);
		entries = structuredClone(next); saved.push(entries);
	};
	function open(source = api.overviewSource(date, entries), file = path) {
		const root = p.document.body.createDiv();
		const overview = new api.DayOverview(root, p.plugin, date, file, source);
		overview.load();
		return { root, close: () => overview.unload() };
	}
	return { open, saved, storage };
}

test('the morning prompt is optional, limited to today and remembered across reloads without creating entries', async () => {
	const p = await calendar();
	const { open, saved, storage } = journal(p);
	const first = open(); await flush();
	assert.equal(button(first.root, 'Refleksion').attributes['aria-pressed'], 'true');
	assert.equal(button(first.root, 'Opret').hidden, true);
	assert.equal(button(first.root, 'Senere').hidden, false);
	assert.equal(first.root.querySelector('[data-day-timeline]'), null);
	button(first.root, 'Senere').fire('click'); await flush();
	assert.equal(button(first.root, 'Tidslinje').attributes['aria-pressed'], 'true');
	assert.ok(first.root.querySelector('[data-day-timeline]'));
	assert.equal(button(first.root, 'Opret').hidden, false);
	first.close();
	p.plugin.reflectionSession = new api.ReflectionSession();
	const next = open(); await flush();
	assert.equal(button(next.root, 'Tidslinje').attributes['aria-pressed'], 'true');
	assert.deepEqual(saved, []);
	assert.deepEqual([...storage.values()], [api.today()]);
	next.close();
	const unrelated = open(api.today(), 'Anden fil.md');
	assert.equal(button(unrelated.root, 'Refleksion'), undefined);
	unrelated.close();
	const historic = journal(p, '2000-01-01').open();
	assert.equal(button(historic.root, 'Tidslinje').attributes['aria-pressed'], 'true');
	button(historic.root, 'Refleksion').fire('click'); await flush();
	assert.equal(button(historic.root, 'Refleksion').attributes['aria-pressed'], 'true');
	historic.close(); await p.view.onClose();
	assert.equal(intervals.size, 0);
});

test('reflections acknowledge only successful saves, keep other drafts through refresh and remain editable', async () => {
	const p = await calendar();
	const { open, saved } = journal(p);
	const first = open(); await flush();
	const grateful = 'I dag er jeg taknemmelig for ';
	fill(first.root, 'Sejre 1', 'Ugemt sejr');
	fill(first.root, grateful + '1', '  En lang tur  ');
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(field(first.root, grateful + '1').value, '  En lang tur  ');
	field(first.root, grateful + '1').fire('keydown', { key: 'Enter', isComposing: true });
	assert.equal(saved.length, 0);
	field(first.root, grateful + '1').fire('keydown', { key: 'Enter' }); await flush();
	assert.deepEqual(saved[0], { gratitude: ['En lang tur'], wins: [], improvements: [] });
	assert.ok(field(first.root, 'Redigér En lang tur').classes.has('is-saved'));
	assert.equal(p.document.activeElement, field(first.root, grateful + '2'));
	first.close();
	const second = open(); await flush();
	const { root } = second;
	assert.equal(button(root, 'Refleksion').attributes['aria-pressed'], 'true');
	assert.equal(field(root, 'Sejre 1').value, 'Ugemt sejr');
	field(root, 'Sejre 1').fire('keydown', { key: 'Enter' }); await flush();
	assert.ok(field(root, 'Redigér Ugemt sejr').classes.has('is-saved'));
	field(root, 'Redigér Ugemt sejr').fire('click');
	fill(root, 'Sejre 1', 'Stod tidligt op');
	field(root.querySelector('[data-reflection="wins"]'), 'Gem refleksion').fire('click'); await flush();
	assert.deepEqual(saved.at(-1).wins, ['Stod tidligt op']);
	fill(root, 'Forbedringer 1', 'Mindre skærmtid');
	field(root, 'Forbedringer 1').fire('keydown', { key: 'Enter' }); await flush();
	assert.ok(field(root, 'Redigér Mindre skærmtid').classes.has('is-saved'));
	field(root, 'Redigér Mindre skærmtid').fire('click');
	fill(root, 'Forbedringer 1', '');
	field(root, 'Forbedringer 1').fire('keydown', { key: 'Enter' }); await flush();
	assert.deepEqual(saved.at(-1).improvements, ['Mindre skærmtid']);
	field(root, 'Fjern refleksion').fire('click'); await flush();
	assert.deepEqual(saved.at(-1).improvements, []);
	p.plugin.store.saveReflections = async () => { throw new Error('Journalen er ændret'); };
	fill(root, 'Forbedringer 1', 'Bevar kladden');
	field(root, 'Forbedringer 1').fire('keydown', { key: 'Enter' }); await flush();
	assert.equal(field(root, 'Forbedringer 1').value, 'Bevar kladden');
	assert.equal(root.all().some(el => el.classes.has('is-saved')), false);
	assert.equal(api.notices.at(-1), 'Journalen er ændret');
	second.close(); await p.view.onClose();
});

test('one gratitude appears at a time for two hours and its timer follows the selected tab and unload', async () => {
	const p = await calendar();
	const { open } = journal(p);
	const source = api.overviewSource(api.today(), { gratitude: ['Sol', 'Ro', 'Søvn'], wins: [], improvements: [] });
	const old = Date.now;
	let now = old();
	Date.now = () => now;
	const { root, close } = open(source);
	try {
		await flush();
		const reminder = root.all().find(el => el.classes.has('pip-gratitude-reminder'));
		const current = () => reminder.children.at(-1).text;
		const advance = minutes => { now += minutes * 60_000; for (const tick of intervals.values()) tick(); };
		assert.equal(reminder.hidden, false);
		assert.equal(current(), 'Sol');
		advance(119); assert.equal(current(), 'Sol');
		advance(1); assert.equal(current(), 'Ro');
		button(root, 'Huskeliste').fire('click'); await flush();
		assert.equal(intervals.size, 1);
		advance(120); assert.equal(current(), 'Søvn');
		advance(120); assert.equal(current(), 'Sol');
		reminder.fire('click'); await flush();
		assert.equal(reminder.hidden, true);
		assert.equal(button(root, 'Refleksion').attributes['aria-pressed'], 'true');
		assert.equal(intervals.size, 0);
		assert.equal(field(root, 'I dag er jeg taknemmelig for 4'), null);
		button(root, 'Færdig').fire('click'); await flush();
		assert.equal(intervals.size, 2);
	} finally { Date.now = old; close(); await p.view.onClose(); }
	assert.equal(intervals.size, 0);
});

test('reflection stays selected across multiple Markdown remounts, including after the animation expires', async () => {
	const p = await calendar();
	const { open } = journal(p);
	const first = open(); await flush();
	fill(first.root, 'Sejre 1', 'Kladde');
	fill(first.root, 'Forbedringer 1', 'En bedre plan');
	field(first.root, 'Forbedringer 1').fire('keydown', { key: 'Enter' }); await flush();
	first.close();
	const second = open(); await flush();
	assert.equal(button(second.root, 'Refleksion').attributes['aria-pressed'], 'true');
	assert.ok(field(second.root, 'Redigér En bedre plan').classes.has('is-saved'));
	second.close();
	const now = Date.now;
	Date.now = () => now() + 5000;
	try {
		const third = open(); await flush();
		assert.equal(button(third.root, 'Refleksion').attributes['aria-pressed'], 'true');
		assert.equal(field(third.root, 'Sejre 1').value, 'Kladde');
		assert.equal(field(third.root, 'Redigér En bedre plan').classes.has('is-saved'), false);
		button(third.root, 'Tidslinje').fire('click');
		third.close();
		const last = open(); await flush();
		assert.equal(button(last.root, 'Tidslinje').attributes['aria-pressed'], 'true');
		last.close();
	} finally { Date.now = now; await p.view.onClose(); }
});

test('the task note view starts on today, navigates dates and updates the same tasks as the day panel', async () => {
	const p = await calendar();
	const root = p.document.body.createDiv();
	await p.plugin.mapStore.saveTask({ id: 'buy', title: 'Køb brød', start: api.today(), time: '', repeat: 'once', completed: [] });
	const view = new api.TaskView({ app: p.plugin.app, container: root }, p.plugin);
	await view.onOpen(); await flush();
	assert.equal(view.getViewType(), api.TASK_VIEW);
	assert.equal(view.getState().date, api.today());
	assert.ok(button(root, 'Køb brød'));
	assert.equal(button(root, 'Aftaler'), undefined);
	const box = field(root, 'Udført: Køb brød');
	box.checked = true; box.fire('change'); await flush();
	assert.deepEqual((await p.plugin.mapStore.readTasks())[0].completed, [api.today()]);
	fill(root, 'Vis opgaver for dato', api.addDays(api.today(), 1), 'change'); await flush();
	assert.equal(button(root, 'Køb brød'), undefined);
	button(root, 'I dag').fire('click'); await flush();
	assert.equal(field(root, 'Udført: Køb brød').checked, true);
	assert.equal(root.all().filter(el => el.text === 'Opret').length, 1);
	button(root, 'Opret').fire('click');
	const modal = api.modals.at(-1); modal.onOpen();
	assert.equal(button(modal.contentEl, 'Opgave').attributes['aria-pressed'], 'true');
	modal.close(); view.unload(); await p.view.onClose();
});

test('the task page groups a cross-year week, handles legacy rows and targets the correct occurrence', async () => {
	const p = await calendar();
	await p.view.onClose();
	const root = p.document.body.createDiv();
	const store = p.plugin.mapStore;
	const series = { id: 'walk', title: 'Gåtur', time: '10:00', start: '2026-12-30', repeat: 'daily',
		skipped: ['2027-01-01'], completed: ['2026-12-31'], color: 'green' };
	await store.saveTask(series);
	p.days['2027-01-01'] = { ...api.emptyDay(), events: [
		{ id: 'old', title: 'Hent avisen', time: '' },
		{ id: 'meeting', title: 'Frokost', time: '', untimed: true },
	] };
	const reads = [], moves = [];
	const read = store.read;
	store.read = month => { reads.push(month); return read(month); };
	store.moveItem = async (...args) => moves.push(args);
	const view = new api.TaskView({ app: p.plugin.app, container: root }, p.plugin);
	await view.setState({ date: '2026-12-31', scope: 'week' }, {});
	await view.onOpen();
	assert.deepEqual(root.querySelectorAll('[data-task-date]').map(el => el.attributes['data-task-date']),
		['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
	assert.equal(root.all().filter(el => el.text === 'Gåtur').length, 4);
	assert.ok(button(root, 'Hent avisen'));
	assert.equal(button(root, 'Frokost'), undefined);
	assert.ok(root.all().some(el => el.text === '1 af 5 udført'));
	const day = date => root.querySelector(`[data-task-date="${date}"]`);
	day('2026-12-31').fire('keydown', { key: 'ArrowRight' });
	assert.equal(p.document.activeElement, day('2027-01-01'));
	day('2027-01-01').fire('click');
	assert.equal(button(root, 'Gåtur'), undefined);
	root.querySelector('[data-day-focus="week"]').fire('click');
	fill(root, 'Søg i listen', 'GÅ');
	assert.equal(button(root, 'Hent avisen'), undefined);
	assert.deepEqual(reads, ['2026-12', '2027-01']);
	const box = root.querySelector('[data-day-focus="check-2027-01-02-task-walk"]');
	box.focus(); box.checked = true; box.fire('change'); await flush();
	assert.deepEqual((await store.readTasks())[0].completed, ['2026-12-31', '2027-01-02']);
	assert.equal(p.document.activeElement.attributes['data-day-focus'], 'check-2027-01-02-task-walk');
	const row = root.querySelector('[data-day-focus="edit-2027-01-03-task-walk"]').parent.parent;
	row.fire('dragstart');
	day('2026-12-28').fire('drop'); await flush();
	assert.deepEqual(moves[0].slice(1, 3), ['2027-01-03', '2026-12-28']);
	root.querySelector('[data-day-focus="more-2027-01-02-task-walk"]').fire('click');
	choose('Flyt til dato…');
	assert.equal(api.modals.at(-1).from, '2027-01-02');
	field(root, 'Næste uge').fire('click'); await flush();
	assert.deepEqual(view.getState(), { date: '2027-01-08', scope: 'week' });
	view.unload();
});

test('the task page filters single tasks and adds a draft once to the selected date and project', async () => {
	const p = await calendar();
	await p.view.onClose();
	const root = p.document.body.createDiv();
	const store = p.plugin.mapStore;
	const date = '2026-11-03';
	const seed = { start: date, time: '', repeat: 'once', completed: [], color: 'red' };
	for (const item of [
		{ id: 'a', title: 'Køb brød', location: 'Havnegade 4' },
		{ id: 'b', title: 'Gåtur', color: 'blue', repeat: 'daily', start: '2026-09-10' },
		{ id: 'c', title: 'Tidlig', start: '2026-01-01' },
		{ id: 'd', title: 'Færdig', start: '2026-01-02', completed: ['2026-01-02'] },
		{ id: 'e', title: 'Sen', start: '2028-03-04' },
	]) await store.saveTask({ ...seed, ...item });
	const view = new api.TaskView({ app: p.plugin.app, container: root }, p.plugin);
	await view.setState({ date }, {});
	await view.onOpen();
	const select = key => root.querySelector(`[data-day-focus="${key}"]`).fire('click');
	select('earlier');
	assert.ok(button(root, 'Tidlig'));
	assert.equal(button(root, 'Færdig'), undefined);
	assert.equal(button(root, 'Gåtur'), undefined);
	select('later');
	assert.ok(button(root, 'Sen'));
	assert.equal(button(root, 'Gåtur'), undefined);
	select('day');
	fill(root, 'Søg i listen', 'havne');
	assert.ok(button(root, 'Køb brød'));
	assert.equal(button(root, 'Gåtur'), undefined);
	fill(root, 'Opgavestatus', 'done', 'change');
	button(root, 'Ryd filtre').fire('click');
	assert.ok(button(root, 'Gåtur'));
	select('project-red');
	assert.equal(button(root, 'Gåtur'), undefined);
	const draft = field(root, 'Ny opgave');
	fill(root, 'Ny opgave', '  Hent kaffe  ');
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(draft.value, '  Hent kaffe  ');
	draft.fire('keydown', { key: 'Enter' }); draft.fire('keydown', { key: 'Enter' }); await flush();
	const created = (await store.readTasks()).filter(task => task.title === 'Hent kaffe');
	assert.equal(created.length, 1);
	assert.deepEqual(created[0], { ...seed, title: 'Hent kaffe', id: created[0].id });
	assert.equal(draft.value, '');
	assert.ok(button(root, 'Hent kaffe'));
	store.saveTask = async () => { throw new Error('Skrivefejl'); };
	fill(root, 'Ny opgave', 'Behold mig');
	button(root, 'Tilføj').fire('click'); await flush();
	assert.equal(draft.value, 'Behold mig');
	assert.equal(api.notices.at(-1), 'Skrivefejl');
	assert.equal(api.requests.length, 0);
	view.unload();
});

test('all projects and the inbox capture undated tasks, filter them and preserve status when scheduling', async () => {
	const p = await calendar();
	await p.view.onClose();
	const root = p.document.body.createDiv();
	const store = p.plugin.mapStore;
	const date = '2026-11-03';
	for (const [id, start, title, color] of [['old', '2024-01-01', 'Brev', 'blue'], ['future', '2035-01-01', 'Rejse', 'red']]) {
		await store.saveTask({ id, start, time: '', title, color, completed: [], repeat: 'once' });
	}
	const view = new api.TaskView({ app: p.plugin.app, container: root }, p.plugin);
	await view.onOpen();
	await view.setState({ date, scope: 'all', fromStorage: true }, {});
	const select = key => root.querySelector(`[data-day-focus="${key}"]`).fire('click');
	assert.equal(field(root, 'Opgavestatus').value, 'open');
	assert.ok(button(root, 'Brev') && button(root, 'Rejse'));
	fill(root, 'Projekt til ny opgave', 'green', 'change');
	fill(root, 'Ny opgave', 'Tjek cykel');
	field(root, 'Ny opgave').fire('keydown', { key: 'Enter' }); await flush();
	const created = (await store.readTasks()).find(t => t.title === 'Tjek cykel');
	assert.equal(created.start, '');
	assert.equal(created.color, 'green');
	assert.equal(created.done, false);
	assert.ok(root.all().some(el => el.text === '3 åbne opgaver · 1 uden dato'));
	assert.deepEqual(root.all().filter(el => el.classes.has('pip-task-group')).map(el => el.children[1].text), ['Blå', 'Grøn', 'Rød']);
	select('project-green');
	assert.ok(button(root, 'Tjek cykel'));
	assert.equal(button(root, 'Brev'), undefined);
	select('project-');
	select('week');
	assert.equal(button(root, 'Tjek cykel'), undefined);
	select('earlier');
	assert.equal(button(root, 'Tjek cykel'), undefined);
	select('inbox');
	assert.equal(button(root, 'Rejse'), undefined);
	select('plan-' + created.id);
	const plan = api.modals.at(-1); plan.onOpen();
	assert.equal(field(plan.contentEl, 'Ny dato').value, '');
	assert.equal(button(plan.contentEl, 'Planlæg').disabled, true);
	plan.close();
	const check = field(root, 'Udført: Tjek cykel');
	check.checked = true; check.fire('change'); await flush();
	assert.equal(button(root, 'Tjek cykel'), undefined);
	fill(root, 'Opgavestatus', 'done', 'change');
	assert.equal(field(root, 'Udført: Tjek cykel').checked, true);
	button(root, 'Tjek cykel').fire('click');
	const edit = api.modals.at(-1); edit.onOpen();
	const undated = field(edit.contentEl, 'Uden dato');
	assert.equal(undated.checked, true);
	undated.checked = false; undated.fire('change');
	fill(edit.contentEl, 'Dato', date, 'change');
	button(edit.contentEl, 'Gem').fire('click'); await flush();
	assert.equal(button(root, 'Tjek cykel'), undefined);
	select('day');
	assert.equal(field(root, 'Udført: Tjek cykel').checked, true);
	const scheduled = (await store.readTasks()).find(t => t.id === created.id);
	assert.deepEqual(scheduled.completed, [date]);
	assert.equal(scheduled.color, 'green');
	button(root, 'Tjek cykel').fire('click');
	const removeDate = api.modals.at(-1); removeDate.onOpen();
	const remove = field(removeDate.contentEl, 'Uden dato');
	remove.checked = true; remove.fire('change');
	button(removeDate.contentEl, 'Gem').fire('click'); await flush();
	assert.equal(button(root, 'Tjek cykel'), undefined);
	assert.equal((await store.readTasks()).find(t => t.id === created.id).done, true);
	select('inbox');
	button(root, 'Opret').fire('click');
	const create = api.modals.at(-1); create.onOpen();
	assert.equal(field(create.contentEl, 'Uden dato').checked, true);
	fill(create.contentEl, 'Titel', 'Husk lampe');
	button(create.contentEl, 'Gem').fire('click'); await flush();
	assert.ok(button(root, 'Husk lampe'));
	assert.equal((await store.readTasks()).filter(t => t.start === '').length, 2);
	view.unload();
});

test('a late week read cannot replace the selected day and a damaged month leaves root tasks usable', async () => {
	const p = await calendar();
	await p.view.onClose();
	const root = p.document.body.createDiv();
	const view = new api.TaskView({ app: p.plugin.app, container: root }, p.plugin);
	const date = '2026-11-16';
	const store = p.plugin.mapStore;
	await store.saveTask({ id: 'keep', title: 'Stadig her', start: date, time: '', repeat: 'once', completed: [] });
	await view.setState({ date }, {});
	await view.onOpen();
	let release;
	store.read = () => new Promise(resolve => { release = resolve; });
	field(root, 'Næste uge').fire('click');
	field(root, 'Forrige uge').fire('click');
	release({ days: {} }); await flush();
	assert.equal(field(root, 'Vis opgaver for dato').value, date);
	assert.ok(button(root, 'Stadig her'));
	store.read = async () => { throw new Error('Fejl i kalenderen'); };
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.ok(button(root, 'Stadig her'));
	assert.equal(root.querySelector('[role="alert"]').text, 'Fejl i kalenderen');
	view.unload();
	p.plugin.mapChanges.trigger('change'); await flush();
	assert.equal(root.children.length, 0);
});

test('storage notes only replace their own active Markdown leaf, with a raw file escape hatch', async () => {
	const p = await calendar();
	const events = {};
	const states = [];
	const menu = new api.Menu();
	const cleanups = [];
	const file = new api.TFile('pip/2026/marts/Power Map.md');
	const other = new api.TFile('pip/Unrelated.md');
	const leaf = {
		setViewState: async state => states.push(state),
		openFile: async target => events['file-open'](target),
		getViewState: () => ({ state: { file: current.file.path } }),
	};
	const current = Object.assign(new api.MarkdownView(), { leaf, file, getViewData: () => '---\npower-map: {}\n---' });
	const { plugin } = p;
	plugin.reflectionSession = new api.ReflectionSession();
	plugin.store.dateForPath = () => null;
	plugin.mapStore.destination = path => path === file.path ? { kind: 'month', date: '2026-03-01' } : null;
	plugin.app.metadataCache = { getFileCache: () => null };
	Object.assign(plugin.app.workspace, {
		on: (name, callback) => { events[name] = callback; },
		onLayoutReady: init => init(),
		getLeaf: () => leaf,
		getLeavesOfType: () => [leaf],
		getActiveViewOfType: () => current,
		getActiveFile: () => current.file,
	});
	plugin.register = cleanup => cleanups.push(cleanup);
	plugin.registerEvent = () => {};
	api.registerNoteOpening(plugin); await flush();
	assert.deepEqual(states, [{ type: api.MAP_VIEW, state: { date: '2026-03-01', mode: 'month', fromStorage: true } }]);
	events['file-open'](file); current.file = other; await flush();
	current.file = file;
	current.getViewData = () => '# Mine egne noter\npower-map: tekst';
	events['file-open'](file); await flush();
	assert.equal(states.length, 1);
	plugin.app.metadataCache.getFileCache = () => ({ frontmatter: { 'power-map': {} } });
	events['file-menu'](menu, file);
	menu.items.find(item => item.title === 'Åbn datafil som tekst').click(); await flush();
	assert.equal(states.length, 1);
	current.file = other; events['file-open'](other); await flush();
	current.file = file; events['file-open'](file); await flush();
	assert.equal(states.length, 2);
	plugin.reflectionSession.editing.set('closed.md', {});
	events['layout-change']();
	assert.equal(plugin.reflectionSession.editing.size, 0);
	events['file-open'](file);
	for (const cleanup of cleanups) cleanup();
	await flush();
	assert.equal(states.length, 2);
	await p.view.onClose();
});

test('file explorer waits for note contents and retries a view change ignored by a busy leaf', async () => {
	const p = await calendar();
	const { plugin } = p;
	const events = {}, cleanups = [], attempts = [];
	const file = Object.assign(new api.TFile('pip/2026/december/Power Map.md'), { stat: { size: 137 } });
	const tasks = Object.assign(new api.TFile('pip/Huskeliste.md'), { stat: { size: 176 } });
	let content = '';
	const leaf = {
		async setViewState(state) {
			attempts.push(state.type);
			if (attempts.length > 1) this.view = { type: state.type };
		},
	};
	const markdown = Object.assign(new api.MarkdownView(), { leaf, file, getViewData: () => content });
	leaf.view = markdown;
	plugin.reflectionSession = new api.ReflectionSession();
	plugin.mapStore.destination = path => path === file.path ? { kind: 'month', date: '2026-12-01' } : { kind: 'tasks', date: api.today() };
	plugin.app.metadataCache = { getFileCache: note => note === file ? { frontmatter: { 'power-map': {} } } : null };
	Object.assign(plugin.app.workspace, {
		on: (name, callback) => { events[name] = callback; },
		onLayoutReady: () => {},
		getActiveViewOfType: () => leaf.view === markdown ? markdown : null,
	});
	plugin.register = cleanup => cleanups.push(cleanup);
	plugin.registerEvent = () => {};
	api.registerNoteOpening(plugin);
	try {
		events['file-open'](file);
		await flush(); await flush();
		assert.deepEqual(attempts, [], 'a cache hit alone does not mean the Markdown leaf is ready');
		content = '---\npower-map: {}\n---';
		await flush(); await flush(); await flush();
		assert.deepEqual(attempts, [api.MAP_VIEW, api.MAP_VIEW]);
		assert.equal(leaf.view.type, api.MAP_VIEW);
		leaf.view = markdown;
		markdown.file = tasks;
		content = '';
		events['file-open'](tasks);
		await flush();
		content = '---\npip-tasks: {}\n---';
		await flush(); await flush();
		assert.equal(leaf.view.type, api.TASK_VIEW);
		assert.equal(attempts.length, 3);

		leaf.view = markdown;
		content = '---\npower-you-tasks: {}\n---';
		events['file-open'](tasks);
		await flush(); await flush();
		assert.equal(leaf.view.type, api.TASK_VIEW);
		assert.equal(attempts.length, 4);

		leaf.view = markdown;
		content = '';
		events['file-open'](tasks); await flush();
		events['file-open'](null);
		content = '---\npower-you-tasks: {}\n---';
		await flush(); await flush();
		assert.equal(attempts.length, 4, 'a pending open cannot take over a later tab');
	} finally {
		for (const cleanup of cleanups) cleanup();
		await p.view.onClose();
	}
});

test('quarter-hour choices show duration and custom appointments appear on the calendar and timeline', async () => {
	const p = await calendar();
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-02');
	overview.onload(); await flush();
	button(root, 'Opret').fire('click');
	const modal = api.modals.at(-1); modal.onOpen();
	const form = modal.contentEl;
	fill(form, 'Titel', 'Træning');
	const start = field(form, 'Aftalens starttid');
	assert.equal(start.children.filter(option => option.value).length, 96);
	fill(form, 'Aftalens starttid', '10:30', 'change');
	const end = field(form, 'Aftalens sluttid');
	assert.deepEqual(end.children.slice(1, 9).map(option => option.text),
		['10:45 (15 min.)', '11:00 (30 min.)', '11:15 (45 min.)', '11:30 (1 t.)', '11:45 (1,25 t.)', '12:00 (1,5 t.)', '12:15 (1,75 t.)', '12:30 (2 t.)']);
	fill(form, 'Aftalens sluttid', '11:30');
	fill(form, 'Gentagelse', 'custom', 'change');
	fill(form, 'Gentag hver', '2');
	field(form, 'onsdag').fire('click');
	fill(form, 'Slutter', 'count', 'change');
	fill(form, 'Forekomster', '3');
	button(form, 'Gem').fire('click'); await flush();
	assert.ok(button(root, 'Træning'));
	for (const date of ['02', '04', '16']) assert.match(p.day('2026-11-' + date).attributes['aria-label'], /1 aftale/);
	for (const date of ['09', '18']) assert.match(p.day('2026-11-' + date).attributes['aria-label'], /0 aftaler/);
	button(root, 'Træning').fire('click');
	const edit = api.modals.at(-1); edit.onOpen();
	assert.equal(field(edit.contentEl, 'Gentag hver').value, '2');
	button(edit.contentEl, 'Slet').fire('click');
	button(edit.contentEl, 'Kun denne dag').fire('click'); await flush();
	assert.ok(!button(root, 'Træning'));
	assert.match(p.day('2026-11-04').attributes['aria-label'], /1 aftale/);
	overview.unload(); await p.view.onClose();
});

test('Ctrl and Command toggle dates, Shift adds or removes ranges from the last click in both views', async () => {
	const p = await calendar();
	for (const mode of ['month', 'year']) {
		await p.view.setState({ date: '2026-11-01', mode }, {});
		const day = d => p.day('2026-11-0' + d);
		const selection = () => p.root.querySelectorAll('[data-map-date]').filter(day => day.classes.has('is-selected')).map(day => day.attributes['data-map-date'].slice(-1));
		day(1).fire('click', { ctrlKey: true });
		day(4).fire('click', { metaKey: true });
		day(7).fire('click', { shiftKey: true });
		assert.deepEqual(selection(), ['1', '4', '5', '6', '7']);
		day(5).fire('click', { shiftKey: true });
		assert.deepEqual(selection(), ['1', '4']);
		day(1).fire('click', { ctrlKey: true });
		assert.deepEqual(selection(), ['4']);
		p.root.fire('keydown', { key: 'Escape', target: day(1) });
		assert.deepEqual(selection(), []);
		assert.equal(p.highlights.length, 0);
		assert.equal(api.modals.length, 0);
	}
	await p.view.onClose();
});

test('copy and paste shortcuts carry selected days across months and leave text fields alone', async () => {
	const p = await calendar();
	const calls = [];
	p.plugin.mapStore.copyDays = async dates => dates.map(date => ({ date }));
	p.plugin.mapStore.pasteDays = async (copies, targets) => calls.push({ copies, targets });
	const press = (key, target) => p.root.fire('keydown', { key, target, ctrlKey: true });
	p.day('2026-11-02').fire('click', { ctrlKey: true });
	p.day('2026-11-04').fire('click', { ctrlKey: true });
	press('c', p.day('2026-11-04'));
	assert.ok(p.day('2026-11-02').classes.has('is-copied'));
	p.button('Næste måned').fire('click'); await flush();
	p.day('2026-12-01').fire('click');
	press('v', field(p.root, 'Vælg måned')); await flush();
	assert.equal(calls.length, 0);
	press('v', p.day('2026-12-01')); await flush();
	assert.deepEqual(calls, [{ copies: [{ date: '2026-11-02' }, { date: '2026-11-04' }], targets: ['2026-12-01'] }]);
	assert.equal(api.modals.length, 0);
	p.root.fire('keydown', { key: 'Escape', target: p.day('2026-12-01') });
	press('v', p.day('2026-12-03')); await flush();
	assert.equal(calls.length, 1);
	await p.view.onClose();
});

test('Map creation defers time, keeps appointments out of the checklist, and journal creation shows time', async () => {
	const p = await calendar();
	const date = '2026-11-02';
	p.day(date).fire('contextmenu');
	choose('Opret aftale');
	const modal = api.modals.at(-1); modal.onOpen();
	const form = modal.contentEl;
	assert.equal(field(form, 'Aftalens starttid').parent.hidden, true);
	assert.equal(field(form, 'Aftalens sluttid').parent.hidden, true);
	button(form, 'Tilføj tidspunkt').fire('click');
	assert.equal(field(form, 'Aftalens starttid').parent.hidden, false);
	button(form, 'Fjern tidspunkt').fire('click');
	fill(form, 'Titel', 'Tur til søen');
	button(form, 'Gem').fire('click'); await flush();
	assert.equal(p.days[date].events[0].time, '');
	assert.equal(p.days[date].events[0].untimed, true);
	assert.match(p.day(date).attributes['aria-label'], /1 aftale/);
	assert.doesNotMatch(p.day(date).attributes['aria-label'], /opgave/);
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, date);
	overview.onload(); await flush();
	assert.ok(button(root, 'Tur til søen'));
	assert.equal(root.querySelector('[data-day-event]'), null);
	button(root, 'Opret').fire('click');
	const fresh = api.modals.at(-1); fresh.onOpen();
	assert.equal(field(fresh.contentEl, 'Aftalens starttid').parent.hidden, false);
	fresh.close();
	button(root, 'Tur til søen').fire('click');
	const edit = api.modals.at(-1); edit.onOpen();
	button(edit.contentEl, 'Tilføj tidspunkt').fire('click');
	fill(edit.contentEl, 'Aftalens starttid', '14:30');
	button(edit.contentEl, 'Gem').fire('click'); await flush();
	assert.equal(p.days[date].events[0].untimed, undefined);
	assert.equal(p.days[date].events[0].time, '14:30');
	assert.ok(root.querySelector('[data-day-event]'));
	overview.unload(); await p.view.onClose();
});

test('calendar rows move appointments and tasks to the pointed day and reject external drops', async () => {
	const p = await calendar();
	const from = '2026-11-01', to = '2026-11-04';
	const task = { id: 'todo', start: from, time: '', title: 'Ring', repeat: 'once', completed: [] };
	await p.plugin.mapStore.saveTask(task);
	const moves = [];
	p.plugin.mapStore.moveItem = async (...args) => moves.push(args);
	p.plugin.mapChanges.trigger('change'); await flush();
	p.day(to).fire('drop');
	assert.equal(moves.length, 0);
	for (const [kind, selector] of [['task', '[data-map-task]'], ['event', '[data-map-event]']]) {
		const row = p.day(from).querySelector(selector);
		assert.equal(row.draggable, true);
		row.fire('dragstart');
		p.day(to).fire('dragover');
		assert.ok(p.day(to).classes.has('is-drop-target'));
		p.day(to).fire('drop'); await flush();
		assert.deepEqual(moves.at(-1).slice(0, 3), [{ kind, item: kind === 'task' ? task : p.days[from].events[0] }, from, to]);
		assert.equal(p.day(to).classes.has('is-drop-target'), false);
	}
	assert.equal(moves.length, 2);
	assert.equal(api.modals.length, 0);
	await p.view.onClose();
});

test('timeline drag snaps relative to the grab point, keeps duration, and cancels without saving', async () => {
	const p = await calendar();
	const date = '2026-11-01';
	const item = p.days[date].events[0];
	item.endTime = '19:30';
	const moves = [];
	p.plugin.mapStore.moveItem = async (...args) => moves.push(args);
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, date);
	overview.onload(); await flush();
	const viewport = root.querySelector('[data-day-timeline]');
	viewport.getBoundingClientRect = () => ({ top: 0, bottom: 420, left: 0, right: 640 });
	viewport.children[0].getBoundingClientRect = () => ({ top: -1300, height: 1920 });
	const card = root.querySelector('[data-day-event]');
	const pointer = { pointerId: 7, isPrimary: true, clientX: 140, button: 0, clientY: 165 };
	card.fire('pointerdown', pointer);
	card.fire('pointermove', { ...pointer, clientY: 207 });
	assert.equal(card.attributes['data-preview'], '18:30–20:00');
	p.document.fire('keydown', { key: 'Escape' });
	assert.equal(card.attributes['data-preview'], undefined);
	assert.equal(moves.length, 0);
	card.fire('pointerdown', pointer);
	card.fire('pointermove', { ...pointer, clientY: 102 });
	card.fire('pointerup', { ...pointer, clientY: 102 }); await flush();
	assert.deepEqual(moves, [[{ kind: 'event', item }, date, date, '17:15', '18:45']]);
	assert.equal(api.modals.length, 0);
	overview.unload(); await p.view.onClose();
});

test('the item menu can move a single occurrence to a date in another year', async () => {
	const p = await calendar();
	const moves = [];
	p.plugin.mapStore.moveItem = async (...args) => moves.push(args);
	const task = { id: 'todo', start: '2026-11-01', time: '10:30', title: 'Ring', repeat: 'weekly', completed: [] };
	await p.plugin.mapStore.saveTask(task);
	p.plugin.mapChanges.trigger('change'); await flush();
	p.day('2026-11-08').querySelector('[data-map-task]').fire('contextmenu');
	choose('Flyt til dato…');
	const modal = api.modals.at(-1); modal.onOpen();
	assert.ok(modal.contentEl.all().some(el => el.text === 'Kun denne forekomst flyttes.'));
	assert.equal(button(modal.contentEl, 'Flyt').disabled, true);
	fill(modal.contentEl, 'Ny dato', '2027-01-03');
	button(modal.contentEl, 'Flyt').fire('click'); await flush();
	assert.deepEqual(moves[0].slice(0, 3), [{ kind: 'task', item: task }, '2026-11-08', '2027-01-03']);
	await p.view.onClose();
});

test('tracking loads lazily in the journal and saves one-tap answers, overnight sleep, percentages and notes', async () => {
	const p = await calendar();
	const date = '2026-11-01';
	const data = { version: 1, days: {} };
	const writes = [];
	let reads = 0;
	p.plugin.mapStore.readTracking = async () => { reads++; return structuredClone(data); };
	p.plugin.mapStore.saveTracking = async (target, patch) => {
		writes.push({ target, patch });
		Object.assign(data.days[target] ??= {}, patch);
	};
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, date);
	overview.onload(); await flush();
	assert.equal(reads, 0);
	button(root, 'Tracking').fire('click'); await flush();
	assert.equal(reads, 1);
	assert.equal(field(root, 'Trackingdato').value, date);
	assert.equal(field(root, 'Søvnlængde').text, '–');
	fill(root, 'Faldt i søvn', '23:30', 'change');
	fill(root, 'Stod op', '07:45', 'change');
	assert.equal(field(root, 'Søvnlængde').text, '8 t. 15 min.');
	fill(root, 'Morgenform', '0', 'change');
	field(root, 'Læst i en bog · Nej').fire('click');
	assert.equal(field(root, 'Læst i en bog · Nej').attributes['aria-pressed'], 'true');
	field(root, 'Kost · 2 · Små afvigelser').fire('click');
	fill(root, 'Meditation', '10:30', 'change');
	fill(root, 'Noter', 'Husk vand');
	button(root, 'Måned').fire('click'); await flush();
	assert.equal(data.days[date].notes, 'Husk vand');
	assert.equal(data.days[date].meditation, 630);
	assert.equal(data.days[date].mood, 0);
	assert.equal(data.days[date].book, false);
	assert.equal(data.days[date].diet, 2);
	assert.ok(root.all().some(el => el.tag === 'td' && el.text === '0/1'));
	assert.ok(root.all().some(el => el.tag === 'td' && el.text === '8 t. 15 min.'));
	button(root, 'År').fire('click'); await flush();
	assert.ok(button(root, 'november'));
	button(root, 'november').fire('click'); await flush();
	button(root, 'Dag').fire('click'); await flush();
	assert.equal(field(root, 'Meditation').value, '10:30');
	field(root, 'Læst i en bog · Nej').fire('click'); await flush();
	assert.equal(data.days[date].book, undefined);
	assert.ok(writes.every(write => write.target === date));
	button(root, 'Tidslinje').fire('click'); await flush();
	assert.equal(field(root, 'Trackingdato'), null);
	overview.unload(); await p.view.onClose();
});

test('custom fields keep their values when reordered or hidden, and PowerMap automation respects no', async () => {
	const p = await calendar();
	const today = api.today();
	const data = { version: 1, days: { [today]: { map: false, book: true, 'custom-water': 2 } } };
	p.plugin.mapStore.readTracking = async () => structuredClone(data);
	p.plugin.mapStore.saveTracking = async (date, patch) => Object.assign(data.days[date], patch);
	p.plugin.settings.trackMap = true;
	await api.recordMapVisit(p.plugin);
	assert.equal(data.days[today].map, false);
	delete data.days[today].map;
	await api.recordMapVisit(p.plugin);
	assert.equal(data.days[today].map, true);
	const root = p.document.body.createDiv();
	p.plugin.settings.columns = api.parseColumns([{ id: 'custom-water', kind: 'number', label: 'Vand' },
		{ id: 'book', label: 'Læst', kind: 'yes', hidden: true }]);
	const panel = new api.TrackingPanel(root, p.plugin, today);
	panel.load(); await flush();
	assert.equal(field(root, 'Vand').value, '2');
	assert.equal(field(root, 'Læst · Ja'), null);
	fill(root, 'Vand', '3', 'change'); await flush();
	assert.equal(data.days[today]['custom-water'], 3);
	assert.equal(data.days[today].book, true);
	panel.unload(); await p.view.onClose();
});

test('tracking settings rename, hide, reorder and add a column without altering recorded data', async () => {
	const p = await calendar();
	p.plugin.mapStore.readTracking = async () => ({ version: 1, days: {} });
	const writes = [];
	p.plugin.mapStore.saveTracking = async (date, patch) => writes.push({ date, patch });
	const root = p.document.body.createDiv();
	const panel = new api.TrackingPanel(root, p.plugin, api.today());
	panel.load(); await flush();
	field(root, 'Stod op nu').fire('click');
	assert.match(field(root, 'Stod op').value, /^\d{2}:\d{2}$/);
	button(root, 'Tilpas felter').fire('click');
	const modal = api.modals.at(-1);
	modal.onOpen();
	const form = modal.contentEl;
	fill(form, 'Feltnavn 1', 'Søvnstart');
	field(form, 'Flyt Stod op op').fire('click');
	const book = field(form, 'Vis Læst i en bog');
	book.checked = false;
	book.fire('change');
	field(form, 'Ny felttype').value = 'number';
	button(form, 'Tilføj felt').fire('click');
	fill(form, 'Feltnavn 13', 'Vand');
	button(form, 'Gem').fire('click'); await flush();
	const columns = p.plugin.settings.columns;
	assert.equal(columns[0].id, 'up');
	assert.equal(columns[1].label, 'Søvnstart');
	assert.equal(columns.find(c => c.id === 'book').hidden, true);
	assert.equal(columns[12].kind, 'number');
	assert.equal(columns[12].label, 'Vand');
	assert.match(columns[12].id, /^custom-/);
	assert.equal(writes.length, 1);
	assert.equal(writes[0].patch.up, field(root, 'Stod op').value);
	panel.unload(); await p.view.onClose();
});

test('project settings and the Forgejo picker associate a weekend task with an issue and keep its location', async () => {
	const p = await calendar();
	p.button('Projekter').fire('click');
	const projects = api.modals.at(-1);
	projects.onOpen();
	field(projects.contentEl, 'Projekt Grøn').fire('click');
	button(projects.contentEl, 'Tilføj integration').fire('click');
	choose('Forgejo');
	const forgejo = openLastModal().contentEl;
	assert.equal(field(forgejo, 'Offentlig Twitch-kalender'), null);
	fill(forgejo, 'Forgejo-projekt', 'https://code.example/tfb/test');
	button(forgejo, 'Gem integration').fire('click'); await flush();
	assert.ok(button(projects.contentEl, 'Forgejo'));
	button(projects.contentEl, 'Tilføj integration').fire('click');
	assert.equal(api.menus.at(-1).some(item => item.title === 'Forgejo'), false);
	projects.close();
	assert.equal(p.plugin.settings.mapColors.find(c => c.id === 'green').repo, 'https://code.example/tfb/test');
	assert.equal(api.requests.length, 0);
	const root = p.document.body.createDiv();
	const overview = new api.DayOverview(root, p.plugin, '2026-11-07');
	overview.onload(); await flush();
	button(root, 'Opret').fire('click');
	const modal = api.modals.at(-1); modal.onOpen();
	const form = modal.contentEl;
	button(form, 'Opgave').fire('click');
	fill(form, 'Opgavens farve', 'green', 'change');
	fill(form, 'Lokation eller mødelink', 'Kontor');
	assert.equal(api.requests.length, 0);
	api.quoteApi.response = async () => ({ status: 200, text: JSON.stringify([{ number: 44, title: 'Weekendprojekt', state: 'open' }]) });
	button(form, 'Vælg issue').fire('click');
	const picker = api.modals.at(-1);
	picker.onOpen(); await flush();
	assert.match(api.requests[0].url, /^https:\/\/code.example\/api\/v1\/repos\/tfb\/test\/issues\?/);
	button(picker.contentEl, '#44 · Weekendprojekt').fire('click');
	assert.equal(field(form, 'Titel').value, '#44 · Weekendprojekt');
	button(form, 'Gem').fire('click'); await flush();
	const task = (await p.plugin.mapStore.readTasks())[0];
	assert.equal(task.issue, 'https://code.example/tfb/test/issues/44');
	assert.equal(task.location, 'Kontor');
	assert.equal(task.color, 'green');
	assert.equal(field(root, 'Åbn issue #44 i Forgejo').attributes.href, task.issue);
	assert.ok(root.all().some(e => e.tag === 'a' && e.attributes.href.includes('maps/dir')));
	button(root, task.title).fire('click');
	const edit = api.modals.at(-1); edit.onOpen();
	button(edit.contentEl, 'Fjern link').fire('click');
	button(edit.contentEl, 'Gem').fire('click'); await flush();
	assert.equal((await p.plugin.mapStore.readTasks())[0].issue, undefined);
	overview.unload(); await p.view.onClose();
});

test('read-only work and Twitch overlays never enter appointments, tasks or the clipboard snapshot', async () => {
	const p = await calendar();
	const date = '2026-11-01';
	const before = structuredClone(p.days[date]);
	const stream = { color: 'purple', title: 'TFB stream', start: new Date(date + 'T20:00:00').getTime(),
		end: new Date(date + 'T22:00:00').getTime(), channel: 'Demo' };
	p.plugin.settings.mapColors.find(c => c.id === 'purple').twitch = '1234';
	p.plugin.twitch = { refresh() {}, read: () => ({ items: [stream] }), forDate: (_, d) => d === date ? [stream] : [] };
	p.plugin.work = { color: 'blue', errors: new Map(), refresh() {}, status: d => d === date ? 'office' : undefined,
		explicit() {}, imported: () => 'office' };
	p.plugin.mapChanges.trigger('change'); await flush();
	const cell = p.day(date);
	assert.match(cell.attributes['aria-label'], /Kontor/);
	assert.match(cell.attributes['aria-label'], /TFB stream/);
	assert.equal(cell.querySelectorAll('[data-map-event]').length, 1);
	cell.fire('click');
	const day = api.modals.at(-1);
	day.onOpen(); await flush();
	assert.ok(day.contentEl.all().some(el => el.tag === 'a' && el.attributes.href === 'https://www.twitch.tv/Demo/schedule'));
	assert.ok(field(day.contentEl, 'Arbejdsdag ' + date));
	assert.deepEqual(p.days[date], before);
	assert.deepEqual(await p.plugin.mapStore.readTasks(), []);
	p.button('Streamplan').fire('click');
	const plan = api.modals.at(-1);
	plan.onOpen(); fill(plan.contentEl, 'Startdato', date, 'change');
	assert.ok(button(plan.contentEl, 'Kopiér til Discord'));
	assert.ok(button(plan.contentEl, 'Kopiér HTML'));
	assert.ok(plan.contentEl.all().some(el => el.text === 'TFB stream'));
	assert.ok(!plan.contentEl.all().some(el => /Kontor|Middag|Ferie/.test(el.text)));
	plan.close(); day.close(); await p.view.onClose();
});

test('tracking adapts to pane width and releases its observer on navigation', async () => {
	const p = await calendar();
	let observe, releases = 0;
	globalThis.ResizeObserver = class {
		constructor(callback) { observe = callback; }
		observe() {}
		disconnect() { releases++; }
	};
	try {
		const root = p.document.body.createDiv();
		p.plugin.mapStore.readTracking = async () => ({ version: 1, days: { '2026-11-02': { mood: 75 } } });
		const panel = new api.TrackingPanel(root, p.plugin, '2026-11-01', 'month');
		panel.load(); await flush();
		const report = root.all().find(el => el.classes.has('pip-track-report'));
		observe([{ contentRect: { width: 390 } }]);
		assert.ok(report.classes.has('is-stacked'));
		assert.ok(report.all().some(e => e.attributes['data-label'] === 'Morgenform' && e.text === '75 %'));
		observe([{ contentRect: { width: 1140 } }]);
		assert.ok(report.classes.has('is-compact'));
		assert.ok(!report.classes.has('is-stacked'));
		observe([{ contentRect: { width: 1700 } }]);
		assert.ok(!report.classes.has('is-compact'));
		button(root, 'Dag').fire('click'); await flush();
		assert.equal(releases, 1);
		panel.unload();
	} finally { delete globalThis.ResizeObserver; await p.view.onClose(); }
});

test('workday report groups the year by month and supports local corrections without any Graph login', async () => {
	const p = await calendar();
	const local = new Map();
	const app = p.plugin.app;
	app.loadLocalStorage = key => local.get(key);
	app.saveLocalStorage = (key, value) => local.set(key, value);
	app.secretStorage = { setSecret() {} };
	const work = p.plugin.work = new api.WorkCalendar(app, () => {
		p.plugin.mapChanges.trigger('work');
		p.plugin.mapChanges.trigger('change');
	});
	p.button('Projekter').fire('click');
	const projects = api.modals.at(-1); projects.onOpen();
	field(projects.contentEl, 'Projekt Blå').fire('click');
	button(projects.contentEl, 'Tilføj integration').fire('click');
	choose('Arbejdsdage i Outlook');
	const setup = openLastModal();
	button(setup.contentEl, 'Brug uden login').fire('click');
	assert.ok(button(projects.contentEl, 'Arbejdsdage'));
	field(projects.contentEl, 'Projekt Grøn').fire('click');
	assert.equal(button(projects.contentEl, 'Arbejdsdage'), undefined);
	button(projects.contentEl, 'Tilføj integration').fire('click');
	assert.equal(api.menus.at(-1).some(item => item.title === 'Arbejdsdage i Outlook'), false);
	projects.close(); await flush();
	p.button('Arbejdsdage').fire('click');
	const report = api.modals.at(-1); report.onOpen();
	fill(report.contentEl, 'Arbejdsdag 2026-11-02', 'office', 'change'); await flush();
	assert.match(p.day('2026-11-02').attributes['aria-label'], /Kontor/);
	assert.equal(work.status('2026-11-02'), 'office');
	report.close();
	p.button('Vis år').fire('click'); await flush();
	p.button('Arbejdsdage').fire('click');
	const year = api.modals.at(-1); year.onOpen();
	assert.ok(year.contentEl.all().some(e => e.text === '1 kontor'));
	assert.equal(year.contentEl.all().filter(e => e.tag === 'select').length, 0);
	button(year.contentEl, 'november 2026').fire('click');
	const november = api.modals.at(-1); november.onOpen();
	assert.equal(field(november.contentEl, 'Arbejdsdag 2026-11-02').value, 'office');
	assert.equal(api.requests.length, 0);
	november.close(); year.close(); await p.view.onClose();
});

test('arrows and dragging share one persisted order across project pickers, legend and year, preserving linked data', async () => {
	const p = await calendar();
	const settings = p.plugin.settings;
	const blue = settings.mapColors[0], green = settings.mapColors[1], yellow = settings.mapColors[2];
	blue.repo = 'https://code.example/tfb/project';
	green.twitch = '12345';
	yellow.hidden = true;
	p.plugin.twitch = { refresh() {}, read() {}, forDate() { return []; } };
	p.plugin.work = { color: 'blue', online: true, errors: new Map(), status() {}, refresh() {} };
	const before = structuredClone(p.days);
	p.button('Projekter').fire('click');
	const projects = openLastModal();
	const list = projects.contentEl;
	assert.equal(field(list, 'Flyt Blå op').disabled, true);
	assert.equal(field(list, 'Flyt Lyserød ned').disabled, true);
	field(list, 'Projekt Grøn').fire('click');
	field(list, 'Flyt Grøn op').fire('click'); await flush();
	assert.equal(field(list, 'Projekt Grøn').attributes['aria-expanded'], 'true');
	assert.ok(button(list, 'Twitch'));
	assert.equal(button(list, 'Forgejo'), undefined);
	assert.equal(field(list, 'Flyt Grøn op').disabled, true);
	assert.deepEqual(p.plugin.settings.mapColors.slice(0, 3), [green, blue, yellow]);
	field(list, 'Flyt Grøn ned').fire('click'); await flush();
	assert.deepEqual(p.plugin.settings.mapColors.slice(0, 3), [blue, green, yellow]);
	const dropOn = target => field(list, 'Projekt ' + target).parent.parent;
	dropOn('Blå').fire('drop'); await flush();
	assert.equal(p.plugin.settings.mapColors[0].id, 'blue');
	field(list, 'Projekt Blå').fire('dragstart');
	dropOn('Gul').fire('dragover');
	dropOn('Gul').fire('drop'); await flush();
	assert.deepEqual(p.plugin.settings.mapColors.slice(0, 3), [green, yellow, blue]);
	assert.deepEqual(api.parseColors(p.plugin.settings.mapColors), p.plugin.settings.mapColors);
	assert.equal(p.plugin.work.color, 'blue');
	assert.deepEqual(p.days, before);
	assert.equal(api.requests.length, 0);
	projects.close();
	await p.view.setState({ date: '2026-11-01', mode: 'month' }, {});
	assert.deepEqual(p.root.all().filter(e => e.classes.has('pip-map-legend-row')).map(e => e.children[1].text).slice(0, 2), ['Grøn', 'Blå']);
	await p.view.setState({ date: '2026-11-01', mode: 'year' }, {});
	assert.deepEqual(p.root.querySelectorAll('[data-map-vision]').slice(0, 2).map(e => e.attributes['data-map-vision']), ['green', 'blue']);
	assert.deepEqual(p.root.querySelectorAll('[data-map-color]').slice(0, 3).map(e => e.attributes['data-map-color']), ['none', 'green', 'blue']);
	await p.view.onClose();
});

test('each integration has separate add, edit and remove controls with no changes to other projects or saved secrets', async () => {
	const p = await calendar();
	const repo = 'https://code.example/owner/repo';
	const secrets = new Map([['power-you-forgejo-blue', JSON.stringify({ repo, token: 'test-secret' })]]);
	p.plugin.app.secretStorage = { getSecret: k => secrets.get(k), setSecret: (k,v) => secrets.set(k,v) };
	p.plugin.settings.mapColors[0].repo = repo;
	const green = structuredClone(p.plugin.settings.mapColors[1]);
	p.button('Projekter').fire('click');
	const projects = openLastModal();
	const list = projects.contentEl;
	field(list, 'Projekt Blå').fire('click');
	assert.ok(button(list, 'Forgejo'));
	assert.equal(button(list, 'Twitch'), undefined);
	button(list, 'Tilføj integration').fire('click');
	choose('Twitch');
	const twitch = openLastModal().contentEl;
	assert.equal(field(twitch, 'Forgejo-projekt'), null);
	assert.equal(field(twitch, 'Adgangstoken til privat projekt'), null);
	fill(twitch, 'Offentlig Twitch-kalender', '12345');
	button(twitch, 'Gem integration').fire('click'); await flush();
	assert.equal(p.plugin.settings.mapColors[0].twitch, '12345');
	assert.equal(p.plugin.settings.mapColors[0].repo, repo);
	button(list, 'Twitch').fire('click');
	const edit = openLastModal().contentEl;
	assert.equal(field(edit, 'Offentlig Twitch-kalender').value, '12345');
	fill(edit, 'Offentlig Twitch-kalender', '56789');
	button(edit, 'Annuller').fire('click');
	assert.equal(p.plugin.settings.mapColors[0].twitch, '12345');
	button(list, 'Twitch').fire('click');
	const remove = openLastModal().contentEl;
	button(remove, 'Fjern integration').fire('click');
	assert.equal(p.plugin.settings.mapColors[0].twitch, '12345');
	button(remove, 'Fjern Twitch fra projektet').fire('click'); await flush();
	assert.equal(p.plugin.settings.mapColors[0].twitch, undefined);
	assert.ok(button(list, 'Forgejo'));
	assert.match(secrets.get('power-you-forgejo-blue'), /test-secret/);
	button(list, 'Forgejo').fire('click');
	const forge = openLastModal().contentEl;
	assert.equal(field(forge, 'Adgangstoken til privat projekt').value, '');
	button(forge, 'Fjern integration').fire('click');
	button(forge, 'Fjern Forgejo fra projektet').fire('click'); await flush();
	assert.equal(p.plugin.settings.mapColors[0].repo, undefined);
	assert.equal(secrets.get('power-you-forgejo-blue'), '');
	assert.deepEqual(p.plugin.settings.mapColors[1], green);
	assert.equal(api.requests.length, 0);
	projects.close(); await p.view.onClose();
});
