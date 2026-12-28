import { Component, Notice, requireApiVersion, setIcon, type App } from 'obsidian';
import type PowerYouPlugin from '../main';
import { today } from '../../core/data/dates';
import { headings, sections, type Reflections, type Section } from '../../core/data/reflections';

export interface JournalEntry { path: string; entries: Reflections; }

const icons = { gratitude: 'heart', wins: 'trophy', improvements: 'sprout' };
const examples = { gratitude: 'Hvad glæder du dig over?', wins: 'Hvad gik godt?', improvements: 'Hvad vil du prøve næste gang?' };
const promptKey = 'power-you-morning';
const rotationMs = 2 * 60 * 60 * 1000;

type Drafts = Partial<Record<Section, { index: number; text: string }>>;
interface Saved { section: Section; index: number; at: number; }
interface Editing { drafts: Drafts; saved?: Saved; }

// Editing the source block can remount its MarkdownRenderChild, including in Live Preview.
export class ReflectionSession {
	readonly editing = new Map<string, Editing>();
	private seen?: string;
	private rotation?: { date: string; start: number };

	gratitude(date: string, items: string[]): string {
		const now = Date.now();
		if (this.rotation?.date !== date) this.rotation = { date, start: now };
		const offset = Math.max(0, now - this.rotation.start);
		return items[Math.floor(offset / rotationMs) % items.length] ?? '';
	}

	firstVisit(app: App, date: string): boolean {
		if (date !== today() || this.seen === date) return false;
		this.seen = date;
		if (requireApiVersion('1.8.7')) {
			try {
				if (app.loadLocalStorage(promptKey) === date) return false;
				app.saveLocalStorage(promptKey, date);
			} catch { /* The in-memory marker also works when local storage is unavailable. */ }
		}
		return true;
	}
}

export class ReflectionPanel extends Component {
	private content?: Component;
	private drafts: Drafts = {};
	private saving = false;
	private closed = false;
	private timer?: number;
	private reminder!: HTMLButtonElement;
	private status!: HTMLElement;
	private groups!: HTMLElement;
	initial = false;

	constructor(private parent: HTMLElement, private plugin: PowerYouPlugin, private date: string,
		private entry: JournalEntry, private show: () => void, private back: HTMLButtonElement) { super(); }

	onload(): void {
		const session = this.plugin.reflectionSession;
		const editing = session.editing.get(this.entry.path);
		this.initial = !!editing || (!this.entry.entries.gratitude.length && session.firstVisit(this.plugin.app, this.date));
		this.drafts = editing?.drafts ?? {};
		// Expire only the animation. A source change can remount the block more than once.
		const last = editing?.saved;
		const saved = last && Date.now() - last.at < 2000 ? last : undefined;
		this.reminder = this.parent.createEl('button', { type: 'button', cls: 'py-gratitude-reminder' });
		this.registerDomEvent(this.reminder, 'click', this.show);
		this.groups = this.parent.createDiv('py-reflections');
		this.status = this.groups.createDiv({ cls: 'py-sr-only', attr: { role: 'status' } });
		this.register(() => { this.closed = true; window.clearInterval(this.timer); });
		this.render(saved);
	}

	setVisible(active: boolean): void {
		this.groups.hidden = !active;
		this.updateBack();
		const editing = this.plugin.reflectionSession.editing;
		if (active) {
			if (!editing.has(this.entry.path)) editing.set(this.entry.path, { drafts: this.drafts });
		} else editing.delete(this.entry.path);
		this.updateReminder();
	}

	private updateReminder(): void {
		const items = this.entry.entries.gratitude;
		window.clearInterval(this.timer);
		this.reminder.hidden = !this.groups.hidden || !items.length || this.date !== today();
		if (this.reminder.hidden) return;
		let shown: string | undefined;
		const update = (): void => {
			if (this.date !== today()) { this.reminder.hidden = true; window.clearInterval(this.timer); return; }
			const text = this.plugin.reflectionSession.gratitude(this.date, items);
			if (text === shown) return;
			shown = text;
			this.reminder.empty();
			setIcon(this.reminder.createSpan({ attr: { 'aria-hidden': 'true' } }), 'heart');
			this.reminder.setAttribute('aria-label', 'Taknemmelig for ' + text + ' – åbn refleksion');
			this.reminder.createSpan({ text });
		};
		update();
		this.timer = window.setInterval(update, 60000);
	}

	private updateBack(): void {
		this.back.hidden = this.groups.hidden || Object.keys(this.drafts).length > 0;
		this.back.setText(this.initial && !this.entry.entries.gratitude.length ? 'Senere' : 'Færdig');
	}

	private render(saved?: Saved, focus?: Section): void {
		this.updateBack();
		if (this.content) this.removeChild(this.content);
		const owner = this.content = this.addChild(new Component());
		// Keep the live region mounted between saves.
		for (const child of Array.from(this.groups.children)) if (child !== this.status) child.remove();
		for (const section of sections) {
			const items = this.entry.entries[section];
			const group = this.groups.createDiv({ cls: 'py-reflection-group', attr: { 'data-reflection': section } });
			const heading = group.createEl('h3');
			setIcon(heading.createSpan({ attr: { 'aria-hidden': 'true' } }), icons[section]);
			heading.createSpan({ text: headings[section] });
			const dots = heading.createSpan({ cls: 'py-reflection-dots', attr: { 'aria-label': `${items.length} af 3`, role: 'img' } });
			for (let i = 0; i < 3; i++) dots.createSpan().toggleClass('is-filled', i < items.length);
			const draft = this.drafts[section];
			const index = draft?.index ?? items.length;
			items.forEach((text, i) => {
				if (index === i) return;
				const row = group.createEl('button', { type: 'button', cls: 'py-reflection-item', attr: { 'aria-label': 'Redigér ' + text } });
				const tick = row.createSpan({ cls: 'py-reflection-tick', attr: { 'aria-hidden': 'true' } });
				setIcon(tick, 'check');
				row.createSpan({ text });
				if (saved?.section === section && saved.index === i) row.addClass('is-saved');
				owner.registerDomEvent(row, 'click', () => {
					if (this.saving) return;
					if (this.drafts[section]) { new Notice('Gem eller annullér din tekst først.'); return; }
					this.drafts[section] = { index: i, text };
					this.render(undefined, section);
				});
			});
			if (index < items.length || items.length < 3) {
				const input = this.editor(owner, group, section, index, draft?.text ?? '');
				if (focus === section || saved?.section === section) input.focus({ preventScroll: true });
			}
		}
		if (saved) this.status.setText(saved.index < 0 ? 'Refleksion fjernet' : 'Refleksion gemt');
	}

	private editor(owner: Component, group: HTMLElement, section: Section, index: number, text: string): HTMLInputElement {
		const previous = this.entry.entries[section][index];
		const row = group.createDiv('py-reflection-field');
		const input = row.createEl('input', { type: 'text', attr: {
			'aria-label': `${headings[section]} ${index + 1}`, placeholder: examples[section], enterkeyhint: 'done',
		} });
		input.value = text;
		const save = row.createEl('button', { type: 'button', cls: 'py-reflection-save' });
		const cancel = row.createEl('button', { type: 'button', attr: { 'aria-label': 'Annullér ændring' } });
		setIcon(cancel, 'x');
		const update = (): void => {
			const value = input.value.trim();
			save.disabled = !value && previous === undefined || value === previous;
			save.setAttribute('aria-label', value || previous === undefined ? 'Gem refleksion' : 'Fjern refleksion');
			setIcon(save, !value && previous !== undefined ? 'trash-2' : 'check');
			cancel.hidden = previous === undefined;
		};
		update();
		const reset = (): void => { delete this.drafts[section]; this.render(undefined, section); };
		const submit = (): void => {
			if (!save.disabled && !this.saving) void this.commit(section, index, input.value.trim());
		};
		owner.registerDomEvent(input, 'input', () => {
			if (input.value || previous !== undefined) this.drafts[section] = { index, text: input.value };
			else delete this.drafts[section];
			this.updateBack();
			update();
		});
		owner.registerDomEvent(input, 'keydown', event => {
			if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
			event.preventDefault();
			event.stopPropagation();
			if (event.key === 'Escape') reset();
			else if (input.value.trim()) submit();
		});
		owner.registerDomEvent(save, 'click', submit);
		owner.registerDomEvent(cancel, 'click', reset);
		return input;
	}

	private async commit(section: Section, index: number, text: string): Promise<void> {
		const items = [...this.entry.entries[section]];
		items.splice(index, 1, ...(text ? [text] : []));
		const next = { ...this.entry.entries, [section]: items };
		const drafts = { ...this.drafts };
		delete drafts[section];
		const saved = { section, index: text ? index : -1, at: Date.now() };
		const editing = this.plugin.reflectionSession.editing;
		editing.set(this.entry.path, { drafts, saved });
		this.saving = true;
		const fields = this.groups.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button');
		fields.forEach(field => { field.disabled = true; });
		try {
			await this.plugin.store.saveReflections(this.entry.path, this.date, this.entry.entries, next);
			if (this.closed) return;
			this.entry.entries = next;
			this.drafts = drafts;
			this.render(saved);
			this.updateReminder();
		} catch (error) {
			if (editing.get(this.entry.path)?.saved === saved) editing.set(this.entry.path, { drafts: this.drafts });
			new Notice(error instanceof Error ? error.message : 'Kunne ikke gemme din refleksion.');
			if (!this.closed) this.render(undefined, section);
		} finally { this.saving = false; }
	}
}
