import { Component, Modal, Notice, Setting, type App } from 'obsidian';
import { dayLabel, type DayColor, type HighlightPatch, type MapDay, type MapMonth, parseDay, fingerprint } from './model';
import type { PowerMapStore } from './store';
import { applyColor, DEFAULT_COLORS, type MapColor } from './colors';

function colorPicker(parent: HTMLElement, owner: Component, selected: DayColor | undefined, colors: MapColor[], change: (color: DayColor) => void): void {
	const palette = parent.createDiv({ cls: 'py-map-palette', attr: { role: 'group', 'aria-label': 'Dagens farve' } });
	const buttons = new Map<DayColor, HTMLButtonElement>();
	const options = [{ id: 'none', name: 'Ingen farve' }, ...colors.filter(color => !color.hidden || color.id === selected)];
	for (const color of options) {
		const button = palette.createEl('button', { text: color.name, attr: { type: 'button', 'aria-pressed': String(color.id === selected) } });
		applyColor(button, colors.find(item => item.id === color.id));
		buttons.set(color.id, button);
		owner.registerDomEvent(button, 'click', () => {
			for (const [id, item] of buttons) item.setAttribute('aria-pressed', String(id === color.id));
			change(color.id);
		});
	}
}

function newId(): string {
	return typeof activeWindow.crypto.randomUUID === 'function' ? activeWindow.crypto.randomUUID()
		: Array.from(activeWindow.crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16)).join('-');
}

export class DayModal extends Modal {
	private owner = new Component();
	private saving = false;
	private draft: MapDay;

	constructor(app: App, private store: PowerMapStore, private date: string, private original: MapDay,
		private onSaved: () => void, private openJournal: () => Promise<void>, private colors: MapColor[] = DEFAULT_COLORS) {
		super(app);
		this.draft = parseDay(original);
	}

	onOpen(): void {
		this.owner.load();
		this.contentEl.addClass('py-map-modal');
		this.setTitle(dayLabel(this.date));
		new Setting(this.contentEl).setName('Dagens vigtigste').addText(text => {
			text.setPlaceholder('Ferie, projekt eller noget særligt').setValue(this.draft.title);
			text.inputEl.maxLength = 200;
			text.onChange(value => { this.draft.title = value; });
		});
		colorPicker(this.contentEl, this.owner, this.draft.color, this.colors, color => { this.draft.color = color; });
		this.contentEl.createEl('h3', { text: 'Det sker også' });
		this.contentEl.createEl('p', { text: 'Tidspunkt er valgfrit. Tomme aftaler gemmes ikke.', cls: 'py-map-muted' });
		const events = this.contentEl.createDiv('py-map-event-editor');
		for (const event of this.draft.events) this.eventRow(events, event);
		new Setting(this.contentEl).addButton(button => button.setButtonText('Tilføj aftale').onClick(() => {
			const event = { id: newId(), title: '', time: '' };
			this.draft.events.push(event);
			this.eventRow(events, event, true);
		}));
		new Setting(this.contentEl).setClass('py-map-modal-actions')
			.addButton(button => button.setButtonText('Åbn journal').onClick(() => {
				void this.save(button.buttonEl, true);
			}))
			.addButton(button => button.setButtonText('Annuller').onClick(() => this.close()))
			.addButton(button => button.setButtonText('Gem').setCta().onClick(() => { void this.save(button.buttonEl, false); }));
	}

	private eventRow(parent: HTMLElement, event: MapDay['events'][number], focus = false): void {
		const row = parent.createDiv('py-map-event-row');
		const time = row.createEl('input', { type: 'time', attr: { 'aria-label': 'Aftalens tidspunkt' } });
		time.value = event.time;
		this.owner.registerDomEvent(time, 'input', () => { event.time = time.value; });
		const title = row.createEl('input', { type: 'text', attr: { placeholder: 'Hvad sker der?', 'aria-label': 'Aftalens titel', maxlength: '200' } });
		title.value = event.title;
		this.owner.registerDomEvent(title, 'input', () => { event.title = title.value; });
		const remove = row.createEl('button', { text: 'Fjern', attr: { type: 'button', 'aria-label': 'Fjern aftalen' } });
		this.owner.registerDomEvent(remove, 'click', () => {
			this.draft.events = this.draft.events.filter(item => item.id !== event.id);
			row.remove();
		});
		if (focus) title.focus();
	}

	private async save(button: HTMLButtonElement, journal: boolean): Promise<void> {
		if (this.saving) return;
		this.saving = true;
		button.disabled = true;
		try {
			const valid = parseDay({ ...this.draft, title: this.draft.title.trim(), events: this.draft.events
				.filter(event => event.title.trim() || event.time).map(event => ({ ...event, title: event.title.trim() })) });
			if (fingerprint(valid) !== fingerprint(this.original)) {
				await this.store.saveDay(this.date, valid, this.original);
				this.onSaved();
			}
			this.close();
			if (journal) {
				try { await this.openJournal(); }
				catch { new Notice('Journalen kunne ikke åbnes. Kalenderændringerne er gemt.'); }
			}
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Dagen kunne ikke gemmes. Prøv igen.');
		} finally { this.saving = false; button.disabled = false; }
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

export class HighlightModal extends Modal {
	private owner = new Component();
	private saving = false;
	private patch: HighlightPatch = {};

	constructor(app: App, private store: PowerMapStore, private dates: string[], private onSaved: () => void, private colors: MapColor[] = DEFAULT_COLORS) { super(app); }

	onOpen(): void {
		this.owner.load();
		this.contentEl.addClass('py-map-modal');
		this.setTitle(`Redigér ${this.dates.length} markerede dage`);
		const sorted = [...this.dates].sort();
		this.contentEl.createEl('p', { text: `${dayLabel(sorted[0] ?? '')} – ${dayLabel(sorted[sorted.length - 1] ?? '')}`, cls: 'py-map-muted' });
		this.contentEl.createEl('p', { text: 'Kun felter, du ændrer, gemmes. Dagenes øvrige aftaler bevares.', cls: 'py-map-muted' });
		let titleInput: HTMLInputElement | undefined;
		new Setting(this.contentEl).setName('Dagens vigtigste').addText(text => {
			titleInput = text.inputEl;
			text.setPlaceholder('Fælles titel til dagene');
			text.inputEl.maxLength = 200;
			text.onChange(value => { this.patch.title = value.trim(); });
		});
		colorPicker(this.contentEl, this.owner, undefined, this.colors, color => { this.patch.color = color; });
		new Setting(this.contentEl).addButton(button => button.setButtonText('Ryd hovedtitler').onClick(() => {
			this.patch.title = '';
			if (titleInput) titleInput.value = '';
			new Notice('Hovedtitlerne fjernes, når ændringen gemmes.');
		}));
		new Setting(this.contentEl).setClass('py-map-modal-actions')
			.addButton(button => button.setButtonText('Annuller').onClick(() => this.close()))
			.addButton(button => button.setButtonText('Gem på markerede dage').setCta().onClick(() => { void this.save(button.buttonEl); }));
	}

	private async save(button: HTMLButtonElement): Promise<void> {
		if (this.saving) return;
		if (!Object.keys(this.patch).length) { new Notice('Vælg en farve eller skriv en titel først.'); return; }
		this.saving = true;
		button.disabled = true;
		try {
			await this.store.saveHighlights(this.dates, this.patch);
			this.onSaved();
			this.close();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Dagene kunne ikke gemmes. Markeringen bevares; prøv igen.');
		} finally { this.saving = false; button.disabled = false; }
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

export function dayFromMonth(data: MapMonth, date: string): MapDay {
	return data.days[date] ?? { title: '', color: 'none', events: [] };
}
