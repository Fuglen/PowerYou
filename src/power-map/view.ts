import { Component, debounce, ItemView, Notice, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import type PowerYouPlugin from '../main';
import { addDays, isDateKey, today } from '../data/dates';
import { DayModal, dayFromMonth, HighlightModal } from './edit';
import { applyColor } from './colors';
import { ColorsModal } from './color-settings';
import { dateRange, dayLabel, monthDates, monthLabel, type MapMonth, shiftMonth, sortedEvents } from './model';

export const MAP_VIEW = 'power-you-map';

export class PowerMapView extends ItemView {
	private date = today();
	private selection = new Set<string>();
	private anchor?: string;
	private multiple = false;
	private renderOwner?: Component;
	private generation = 0;
	private closed = false;
	private drag?: { start: string; base: Set<string>; moved: boolean };
	private suppressClick = false;
	private suppressTimer?: number;
	private refresh = debounce(() => { void this.render(); }, 150, true);

	constructor(leaf: WorkspaceLeaf, private plugin: PowerYouPlugin) { super(leaf); }
	getViewType(): string { return MAP_VIEW; }
	getDisplayText(): string { return 'Power Map'; }
	getIcon(): string { return 'calendar-days'; }
	getState(): Record<string, unknown> { return { date: this.date }; }

	async setState(state: Record<string, unknown>, result: ViewStateResult): Promise<void> {
		if (typeof state.date === 'string' && isDateKey(state.date)) this.date = state.date;
		await super.setState(state, result);
		await this.render();
	}

	onOpen(): Promise<void> {
		this.closed = false;
		this.contentEl.addClass('py-power-map');
		this.registerEvent(this.plugin.mapChanges.on('change', () => this.refresh()));
		this.register(() => { this.refresh.cancel(); window.clearTimeout(this.suppressTimer); });
		return this.render();
	}

	onClose(): Promise<void> {
		this.closed = true;
		this.generation++;
		this.refresh.cancel();
		window.clearTimeout(this.suppressTimer);
		if (this.renderOwner) this.removeChild(this.renderOwner);
		return Promise.resolve();
	}

	private move(date: string): void {
		if (!isDateKey(date)) return;
		this.date = date;
		void this.app.workspace.requestSaveLayout();
		void this.render();
	}

	private async render(): Promise<void> {
		if (this.closed) return;
		const generation = ++this.generation;
		const focused = this.contentEl.ownerDocument.activeElement;
		const focusKey = focused && this.contentEl.contains(focused) ? focused.getAttribute('data-map-focus') : null;
		if (this.renderOwner) this.removeChild(this.renderOwner);
		const owner = this.addChild(new Component());
		this.renderOwner = owner;
		this.drag = undefined;
		this.contentEl.empty();
		const header = this.contentEl.createDiv('py-map-header');
		header.createEl('h1', { text: 'Power Map' });
		const month = header.createDiv('py-map-month-nav');
		this.button(month, owner, '←', () => this.move(shiftMonth(this.date, -1)), 'Forrige måned').disabled = !isDateKey(shiftMonth(this.date, -1));
		month.createEl('h2', { text: monthLabel(this.date) });
		this.button(month, owner, '→', () => this.move(shiftMonth(this.date, 1)), 'Næste måned').disabled = !isDateKey(shiftMonth(this.date, 1));
		const input = month.createEl('input', { type: 'month', attr: { lang: 'da', min: '0001-01', max: '9999-12', 'aria-label': 'Vælg måned', 'data-map-focus': 'month' } });
		input.value = this.date.slice(0, 7);
		owner.registerDomEvent(input, 'change', () => { if (isDateKey(input.value + '-01')) this.move(input.value + '-01'); else input.value = this.date.slice(0, 7); });
		this.button(month, owner, 'I dag', () => this.move(today()));
		const toolbar = this.contentEl.createDiv('py-map-toolbar');
		const mode = this.button(toolbar, owner, this.multiple ? 'Afslut markering' : 'Markér flere dage', () => {
			this.multiple = !this.multiple;
			if (!this.multiple) this.selection.clear();
			void this.render();
		}, 'Markér flere dage');
		mode.setAttribute('aria-pressed', String(this.multiple));
		const edit = this.button(toolbar, owner, 'Redigér markering', () => {
			new HighlightModal(this.app, this.plugin.mapStore, [...this.selection], () => this.changed(true), this.plugin.settings.mapColors).open();
		});
		const clear = this.button(toolbar, owner, 'Ophæv markering', () => { this.selection.clear(); this.updateSelection(); });
		const count = toolbar.createSpan({ cls: 'py-map-muted', attr: { role: 'status', 'data-map-count': '' } });
		edit.setAttribute('data-map-edit', ''); clear.setAttribute('data-map-clear', '');
		edit.disabled = this.selection.size === 0; clear.disabled = this.selection.size === 0;
		count.setText(`${this.selection.size} dage markeret`);
		count.hidden = edit.hidden = clear.hidden = !this.multiple && this.selection.size === 0;
		this.contentEl.createEl('p', { text: this.multiple
			? 'Tryk på dagene, træk med musen, eller brug Shift-klik til en sammenhængende periode. Markeringen kan fortsætte i næste måned.'
			: 'Vælg en dag for at skrive, farvelægge eller åbne dens journal.', cls: 'py-map-muted' });
		const body = this.contentEl.createDiv('py-map-body');
		try {
			const data = await this.plugin.mapStore.openMonth(this.date.slice(0, 7));
			if (generation !== this.generation) return;
			this.calendar(body, owner, data);
			this.updateSelection();
		} catch (error) {
			if (generation !== this.generation) return;
			body.createEl('p', { text: error instanceof Error ? error.message : 'Kalenderen kunne ikke læses.', cls: 'py-map-error', attr: { role: 'alert' } });
		}
		if (generation === this.generation && focusKey && this.contentEl.ownerDocument.activeElement === this.contentEl.ownerDocument.body) {
			Array.from(this.contentEl.querySelectorAll<HTMLElement>('[data-map-focus]')).find(element => element.getAttribute('data-map-focus') === focusKey)?.focus({ preventScroll: true });
		}
	}

	private calendar(parent: HTMLElement, owner: Component, data: MapMonth): void {
		const layout = parent.createDiv('py-map-layout');
		const calendar = layout.createDiv('py-map-calendar');
		this.legend(layout, owner, data);
		const weekdays = calendar.createDiv({ cls: 'py-map-weekdays', attr: { 'aria-hidden': 'true' } });
		for (const day of ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn']) weekdays.createSpan({ text: day });
		const grid = calendar.createDiv({ cls: 'py-map-grid', attr: { role: 'group', 'aria-label': monthLabel(this.date) } });
		const dates = monthDates(this.date);
		const offset = (new Date(`${dates[0]}T12:00:00`).getDay() + 6) % 7;
		for (let i = 0; i < offset; i++) grid.createDiv({ cls: 'py-map-blank', attr: { 'aria-hidden': 'true' } });
		for (const date of dates) {
			const day = dayFromMonth(data, date);
			const button = grid.createEl('button', { cls: `py-map-day py-map-color-${day.color}`, attr: {
				type: 'button', 'data-map-date': date, 'data-map-focus': date,
				'aria-label': `${dayLabel(date)}${day.title ? `, ${day.title}` : ''}, ${day.events.length} aftaler`,
			} });
			if (date === today()) { button.addClass('is-today'); button.setAttribute('aria-current', 'date'); }
			const heading = button.createSpan({ cls: 'py-map-day-heading' });
			const color = this.plugin.settings.mapColors.find(color => color.id === day.color);
			applyColor(heading, color);
			heading.createSpan({ text: String(Number(date.slice(8))), cls: 'py-map-day-number' });
			heading.createEl('strong', { text: day.title, cls: 'py-map-day-title', attr: { title: day.title } });
			if (color) button.setAttribute('aria-label', `${button.getAttribute('aria-label')}, ${color.name}`);
			const events = button.createDiv('py-map-events');
			for (const event of sortedEvents(day.events).slice(0, 4)) events.createDiv({ text: `${event.time ? event.time + ' ' : ''}${event.title}`, cls: 'py-map-event' });
			if (day.events.length) button.createSpan({ text: `${day.events.length} aftaler`, cls: day.events.length > 4 ? 'py-map-event-count py-map-has-more' : 'py-map-event-count' });
			owner.registerDomEvent(button, 'click', event => this.clickDay(date, event.shiftKey, data));
			owner.registerDomEvent(button, 'pointerdown', event => {
				if (this.multiple && event.pointerType === 'mouse' && event.button === 0) this.drag = { start: date, base: new Set(this.selection), moved: false };
			});
			owner.registerDomEvent(button, 'pointerenter', () => {
				if (!this.drag) return;
				this.drag.moved = true;
				this.selectRange(this.drag.start, date, this.drag.base);
			});
			owner.registerDomEvent(button, 'keydown', event => {
				const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
				if (offset === undefined) return;
				const target = grid.querySelector<HTMLButtonElement>(`[data-map-date="${addDays(date, offset)}"]`);
				if (target) { event.preventDefault(); target.focus(); }
			});
		}
		owner.registerDomEvent(grid.ownerDocument, 'pointerup', () => {
			if (this.drag?.moved) {
				this.suppressClick = true;
				window.clearTimeout(this.suppressTimer);
				this.suppressTimer = window.setTimeout(() => { this.suppressClick = false; }, 0);
			}
			this.drag = undefined;
		});
		owner.registerDomEvent(grid.ownerDocument, 'pointercancel', () => { this.drag = undefined; });
	}


	private legend(parent: HTMLElement, owner: Component, data: MapMonth): void {
		const legend = parent.createEl('aside', { cls: 'py-map-legend', attr: { 'aria-label': 'Farveforklaring' } });
		legend.createEl('h3', { text: 'Farveforklaring' });
		const used = new Set(Object.values(data.days).map(day => day.color));
		for (const color of this.plugin.settings.mapColors.filter(color => !color.hidden || used.has(color.id))) {
			const row = legend.createDiv('py-map-legend-row');
			const swatch = row.createSpan({ cls: 'py-map-swatch', attr: { 'aria-hidden': 'true' } });
			applyColor(swatch, color);
			row.createSpan({ text: color.name });
		}
		this.button(legend, owner, 'Tilpas farver', () => new ColorsModal(this.app, this.plugin).open());
	}

	private clickDay(date: string, shift: boolean, data: MapMonth): void {
		if (this.suppressClick) { this.suppressClick = false; return; }
		if (shift && this.anchor) {
			this.multiple = true;
			this.selectRange(this.anchor, date, this.selection);
			void this.render();
		} else if (this.multiple) {
			if (this.selection.has(date)) this.selection.delete(date); else if (this.selection.size < 366) this.selection.add(date);
			this.anchor = date;
			this.updateSelection();
		} else {
			this.anchor = date;
			new DayModal(this.app, this.plugin.mapStore, date, dayFromMonth(data, date), () => this.changed(false),
				() => this.plugin.store.open(date, this.app.workspace.getLeaf('tab')), this.plugin.settings.mapColors).open();
		}
	}

	private selectRange(first: string, last: string, base: Set<string>): void {
		try {
			const next = new Set([...base, ...dateRange(first, last)]);
			if (next.size > 366) throw new Error('Markér højst 366 dage ad gangen.');
			this.selection = next;
			this.updateSelection();
		} catch (error) { new Notice(error instanceof Error ? error.message : 'Dagene kunne ikke markeres.'); }
	}

	private updateSelection(): void {
		for (const button of Array.from(this.contentEl.querySelectorAll<HTMLButtonElement>('[data-map-date]'))) {
			const selected = this.selection.has(button.getAttribute('data-map-date') ?? '');
			button.toggleClass('is-selected', selected);
			if (this.multiple) button.setAttribute('aria-pressed', String(selected)); else button.removeAttribute('aria-pressed');
		}
		const count = this.contentEl.querySelector<HTMLElement>('[data-map-count]');
		if (count) { count.setText(`${this.selection.size} dage markeret`); count.hidden = !this.multiple && this.selection.size === 0; }
		for (const button of Array.from(this.contentEl.querySelectorAll<HTMLButtonElement>('[data-map-edit], [data-map-clear]'))) {
			button.disabled = this.selection.size === 0; button.hidden = !this.multiple && this.selection.size === 0;
		}
	}

	private changed(clear: boolean): void {
		if (clear) { this.selection.clear(); this.multiple = false; }
		this.plugin.mapChanges.trigger('change');
	}

	private button(parent: HTMLElement, owner: Component, label: string, callback: () => void, aria = label): HTMLButtonElement {
		const button = parent.createEl('button', { text: label, attr: { type: 'button', 'aria-label': aria, 'data-map-focus': aria } });
		owner.registerDomEvent(button, 'click', callback);
		return button;
	}
}
