import { loadProjects, projectBadges } from '../projects/display';
import { ProjectsModal } from '../projects/settings';
import { StreamPlanModal } from '../projects/stream-plan';
import { WorkReport } from '../projects/work-ui';
import { MapSelection } from './selection';
import { MapDrag } from './move';
import { appointmentsOn } from '../../core/tasks/model';
import { Component, debounce, ItemView, Notice, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import type PipPlugin from '../main';
import { addDays, isDateKey, today } from '../../core/data/dates';
import { DayModal, dayFromMonth, HighlightModal } from './edit';
import { applyColor } from './colors';
import { yearMonths, emptyDay, monthDates, monthLabel, type MapMonth, shiftMonth } from '../../core/power-map/model';
import { renderMonth, renderYear } from './calendar';
import { addCreateItems, contextMenu, itemMenu } from '../ui/item-menu';
import { YearProjects } from './year-projects';

export const MAP_VIEW = 'power-you-map';

export class PowerMapView extends ItemView {
	navigation = true;
	private date = today();
	private mode: 'month' | 'year' = 'month';
	private projects: YearProjects;
	private selection: MapSelection;
	private renderOwner?: Component;
	private generation = 0;
	private closed = false;
	private drag?: { start: string; base: Set<string>; moved: boolean };
	private suppressClick = false;
	private suppressTimer?: number;
	private refresh = debounce(() => { void this.render(); }, 150, true);

	constructor(leaf: WorkspaceLeaf, private plugin: PipPlugin) {
		super(leaf);
		this.projects = new YearProjects(plugin);
		this.selection = new MapSelection(this.contentEl, plugin);
	}
	getViewType(): string { return MAP_VIEW; }
	getDisplayText(): string { return 'PowerMap'; }
	getIcon(): string { return 'calendar-days'; }
	getState(): Record<string, unknown> { return { date: this.date, mode: this.mode }; }

	async setState(state: Record<string, unknown>, result: ViewStateResult): Promise<void> {
		if (typeof state.date === 'string' && isDateKey(state.date)) this.date = state.date;
		if (state.mode === 'year' || state.mode === 'month') this.mode = state.mode;
		await super.setState(state, result);
		if (state.fromStorage) result.history = false;
		await this.render();
	}

	onOpen(): Promise<void> {
		this.closed = false;
		this.contentEl.addClass('pip-power-map');
		this.registerEvent(this.plugin.mapChanges.on('change', () => this.refresh()));
		this.register(() => { this.refresh.cancel(); window.clearTimeout(this.suppressTimer); });
		return this.render();
	}

	onClose(): Promise<void> {
		this.closed = true;
		this.selection.cancel();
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
		this.contentEl.toggleClass('is-year', this.mode === 'year');
		loadProjects(this.plugin, this.mode === 'month' ? this.date.slice(0, 7) : undefined);
		this.renderNavigation(owner);
		const toolbar = this.contentEl.createDiv('pip-map-toolbar');
		const mode = this.button(toolbar, owner, this.selection.multiple ? 'Afslut markering' : 'Markér flere dage', () => {
			this.selection.multiple = !this.selection.multiple;
			if (!this.selection.multiple) this.selection.cancel();
			void this.render();
		}, 'Markér flere dage');
		mode.setAttribute('aria-pressed', String(this.selection.multiple));
		mode.setAttribute('title', 'Ctrl-klik for enkelte dage. Shift-klik for en periode.');
		const edit = this.button(toolbar, owner, this.mode === 'year' ? 'Farvelæg markering' : 'Redigér markering', () => {
			if (this.mode === 'year') { void this.paint([...this.selection.dates], true); return; }
			new HighlightModal(this.app, this.plugin.mapStore, [...this.selection.dates], () => this.changed(true), this.plugin.settings.mapColors).open();
		});
		const clear = this.button(toolbar, owner, 'Ophæv markering', () => { this.selection.clear(); this.selection.update(); });
		this.selection.bind(owner, toolbar, edit, clear);
		this.button(toolbar, owner, 'Projekter', () => new ProjectsModal(this.plugin).open());
		if (this.plugin.work?.color) {
			const error = this.plugin.work.errors.get(this.date.slice(0, 7));
			const report = this.button(toolbar, owner, error ? 'Arbejdsdage ⚠' : 'Arbejdsdage',
				() => new WorkReport(this.plugin, this.date, this.mode === 'year').open());
			if (error) report.setAttribute('title', error);
		}
		if (this.plugin.settings.mapColors.some(c => c.twitch)) {
			const error = this.plugin.settings.mapColors.some(c => this.plugin.twitch.read(c)?.error);
			this.button(toolbar, owner, error ? 'Streamplan ⚠' : 'Streamplan', () => new StreamPlanModal(this.plugin).open());
		}
		if (this.selection.multiple || this.mode === 'year') this.contentEl.createEl('p', { text: this.selection.multiple
			? 'Klik eller træk for at markere. Shift-klik tilføjer eller fjerner en periode.'
			: 'Vælg en projektfarve, og tryk på dagene for at farvelægge.', cls: 'pip-map-muted pip-map-hint' });
		const body = this.contentEl.createDiv('pip-map-body');
		try {
			if (this.mode === 'year') {
				const year = this.date.slice(0, 4);
				const [months, visions] = await Promise.all([
					Promise.all(yearMonths(year).map(month => this.plugin.mapStore.openMonth(month))),
					this.plugin.mapStore.readYear(year),
				]);
				if (generation !== this.generation) return;
				const layout = body.createDiv('pip-map-year-layout');
				renderYear(layout, year, months, this.plugin.settings.mapColors, (button, date, data) => this.bindDay(button, date, data, owner));
				this.projects.render(layout, owner, year, visions, new Set(months.flatMap(month => Object.values(month.days).map(day => day.color))));
			} else {
				const [data, schedule] = await Promise.all([
					this.plugin.mapStore.openMonth(this.date.slice(0, 7)),
					this.plugin.mapStore.readSchedule().catch((error: unknown) => {
						if (generation === this.generation) new Notice(error instanceof Error ? error.message : 'Huskelisten kunne ikke læses.');
						return { version: 1 as const, tasks: [] };
					}),
				]);
				if (generation !== this.generation) return;
				for (const date of monthDates(this.date)) {
					const events = appointmentsOn(schedule, date);
					if (events.length) {
						const day = data.days[date] ?? emptyDay();
						data.days[date] = { ...day, events: [...day.events, ...events] };
					}
				}
				const layout = body.createDiv('pip-map-layout');
				const drag = new MapDrag(owner, this.plugin, this.selection.multiple);
				renderMonth(layout, this.date, data, this.plugin.settings.mapColors, (button, date, data) => {
					this.bindDay(button, date, data, owner);
					drag.bindTarget(button, date);
				}, schedule.tasks, (row, date, entry) => {
					owner.registerDomEvent(row, 'contextmenu', event => itemMenu(event, this.plugin, date, entry));
					drag.bindItem(row, date, entry);
				});
				this.legend(layout, data);
			}
			this.bindDrag(owner);
			this.selection.update();
		} catch (error) {
			if (generation !== this.generation) return;
			body.createEl('p', { text: error instanceof Error ? error.message : 'Kalenderen kunne ikke læses.', cls: 'pip-map-error', attr: { role: 'alert' } });
		}
		if (generation === this.generation && focusKey && this.contentEl.ownerDocument.activeElement === this.contentEl.ownerDocument.body) {
			Array.from(this.contentEl.querySelectorAll<HTMLElement>('[data-map-focus]')).find(element => element.getAttribute('data-map-focus') === focusKey)?.focus({ preventScroll: true });
		}
	}

	private renderNavigation(owner: Component): void {
		const year = this.mode === 'year';
		const header = this.contentEl.createDiv('pip-map-header');
		const modes = header.createDiv({ cls: 'pip-map-modes', attr: { role: 'group', 'aria-label': 'Kalendervisning' } });
		for (const [value, label] of [['month', 'Måned'], ['year', 'År']] as const) {
			const button = this.button(modes, owner, label, () => { this.mode = value; this.move(this.date); }, `Vis ${label.toLocaleLowerCase('da-DK')}`);
			button.setAttribute('aria-pressed', String(this.mode === value));
		}
		const nav = header.createDiv('pip-map-month-nav');
		const shift = (direction: number): string => year
			? `${String(Number(this.date.slice(0, 4)) + direction).padStart(4, '0')}-01-01` : shiftMonth(this.date, direction);
		this.button(nav, owner, '←', () => this.move(shift(-1)), year ? 'Forrige år' : 'Forrige måned').disabled = !isDateKey(shift(-1));
		nav.createEl('h2', { text: year ? this.date.slice(0, 4) : monthLabel(this.date) });
		this.button(nav, owner, '→', () => this.move(shift(1)), year ? 'Næste år' : 'Næste måned').disabled = !isDateKey(shift(1));
		const input = nav.createEl('input', { type: year ? 'number' : 'month', attr: {
			lang: 'da', min: year ? '1' : '0001-01', max: year ? '9999' : '9999-12', step: '1',
			'aria-label': year ? 'Vælg år' : 'Vælg måned', 'data-map-focus': year ? 'year' : 'month',
		} });
		input.value = year ? String(Number(this.date.slice(0, 4))) : this.date.slice(0, 7);
		owner.registerDomEvent(input, 'change', () => {
			const next = year ? `${input.value.padStart(4, '0')}-01-01` : input.value + '-01';
			if (isDateKey(next)) this.move(next);
			else input.value = year ? String(Number(this.date.slice(0, 4))) : this.date.slice(0, 7);
		});
		this.button(nav, owner, 'I dag', () => this.move(today()));
	}

	private bindDay(button: HTMLButtonElement, date: string, data: MapMonth, owner: Component): void {
		projectBadges(button, this.plugin, date, this.mode === 'year');
		owner.registerDomEvent(button, 'click', event => this.clickDay(date, event, data));
		owner.registerDomEvent(button, 'contextmenu', event => contextMenu(event, menu => {
			menu.addItem(item => item.setTitle('Åbn PowerJournal').setIcon('notebook-pen')
				.onClick(() => this.plugin.run(() => this.openJournal(date))));
			if (this.mode === 'year') menu.addItem(item => item.setTitle('Redigér dagen').setIcon('pencil')
				.onClick(() => this.openDay(date, data)));
			menu.addItem(item => item.setTitle('Vis huskeliste').setIcon('list-checks')
				.onClick(() => this.openDay(date, data, true)));
			menu.addSeparator();
			addCreateItems(menu, this.plugin, date, { deferTime: true });
		}));
		owner.registerDomEvent(button, 'pointerdown', event => {
			if (this.selection.multiple && event.pointerType === 'mouse' && event.button === 0) this.drag = { start: date, base: new Set(this.selection.dates), moved: false };
		});
		owner.registerDomEvent(button, 'pointerenter', () => {
			if (!this.drag) return;
			this.drag.moved = true;
			this.selection.range(this.drag.start, date, this.drag.base, this.drag.base.has(this.drag.start));
		});
		owner.registerDomEvent(button, 'keydown', event => {
			const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
			const offset = offsets[event.key];
			const next = offset === undefined ? '' : addDays(date, offset);
			const target = this.contentEl.querySelector<HTMLButtonElement>(`[data-map-date="${next}"]`);
			if (target) { event.preventDefault(); target.focus(); }
		});
	}

	private bindDrag(owner: Component): void {
		owner.registerDomEvent(this.contentEl.ownerDocument, 'pointerup', () => {
			if (this.drag?.moved) {
				this.suppressClick = true;
				window.clearTimeout(this.suppressTimer);
				this.suppressTimer = window.setTimeout(() => { this.suppressClick = false; }, 0);
			}
			this.drag = undefined;
		});
		owner.registerDomEvent(this.contentEl.ownerDocument, 'pointercancel', () => { this.drag = undefined; });
	}


	private legend(parent: HTMLElement, data: MapMonth): void {
		const legend = parent.createEl('aside', { cls: 'pip-map-legend', attr: { 'aria-label': 'Farveforklaring' } });
		legend.createEl('h3', { text: 'Farveforklaring' });
		const used = new Set(Object.values(data.days).flatMap(day => [day.color, ...day.events.map(event => event.color)]));
		for (const color of this.plugin.settings.mapColors.filter(color => !color.hidden || used.has(color.id))) {
			const row = legend.createDiv('pip-map-legend-row');
			const swatch = row.createSpan({ cls: 'pip-map-swatch', attr: { 'aria-hidden': 'true' } });
			applyColor(swatch, color);
			row.createSpan({ text: color.name });
		}
	}

	private clickDay(date: string, event: MouseEvent, data: MapMonth): void {
		if (this.suppressClick) { this.suppressClick = false; return; }
		const toggle = event.ctrlKey || event.metaKey || this.selection.multiple;
		if (toggle || event.shiftKey || this.selection.choosingTarget) {
			this.selection.select(date, event.shiftKey, toggle);
			return;
		}
		this.selection.clear();
		this.selection.update();
		if (this.mode === 'year') { void this.paint([date], false); return; }
		this.openDay(date, data);
	}

	private openJournal(date: string): Promise<void> {
		return this.plugin.store.open(date, this.app.workspace.getLeaf('tab'));
	}

	private openDay(date: string, data: MapMonth, tasks = false): void {
		new DayModal(this.plugin, date, dayFromMonth(data, date), () => this.openJournal(date), tasks).open();
	}

	private async paint(dates: string[], clear: boolean): Promise<void> {
		if (!this.projects.color) { new Notice('Vælg en projektfarve i siden først.'); return; }
		try {
			await this.plugin.mapStore.saveHighlights(dates, { color: this.projects.color });
			this.changed(clear);
		} catch (error) { new Notice(error instanceof Error ? error.message : 'Farven kunne ikke gemmes. Prøv igen.'); }
	}

	private changed(clear: boolean): void {
		if (clear) { this.selection.clear(); this.selection.multiple = false; }
		this.plugin.mapChanges.trigger('change');
	}

	private button(parent: HTMLElement, owner: Component, label: string, callback: () => void, aria = label): HTMLButtonElement {
		const button = parent.createEl('button', { text: label, attr: { type: 'button', 'aria-label': aria, 'data-map-focus': aria } });
		owner.registerDomEvent(button, 'click', callback);
		return button;
	}
}
