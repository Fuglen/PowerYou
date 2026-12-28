import { Component, ItemView, Modal, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import type PowerYouPlugin from '../main';
import { addDays, isDateKey, MONTHS, today } from '../../core/data/dates';
import { monthDates, monthLabel, shiftMonth } from '../../core/power-map/model';
import { DailyFields } from './fields';
import { ColumnsModal } from './settings';
import { defaultColumns, formatValue, summary, valueOf, type Row, type TrackingYear } from '../../core/tracking/model';

export const TRACKING_VIEW = 'power-you-tracking';
type Mode = 'day' | 'month' | 'year';
const shortLabels: Record<string, string> = {
	asleep: 'Søvnstart', sleep: 'Søvn', mood: 'Morgen', map: 'Map', book: 'Læsning', workout: 'Træning',
	performance: 'Indsats', plan: 'Planlagt', meditation: 'Medit.',
};

export class TrackingPanel extends Component {
	private content?: Component;
	private generation = 0;
	private mode: Mode;

	constructor(private root: HTMLElement, private plugin: PowerYouPlugin, private date: string, mode: Mode = 'day',
		private changed?: (date: string, mode: Mode) => void, private expanded = false) {
		super();
		this.mode = mode;
	}

	onload(): void {
		this.root.addClass('py-tracking');
		this.registerEvent(this.plugin.mapChanges.on('tracking-settings', () => { void this.render(); }));
		this.registerEvent(this.plugin.mapChanges.on('tracking-change', (date) => {
			if (this.mode !== 'day' && typeof date === 'string' && date.slice(0, 4) === this.date.slice(0, 4)) void this.render();
		}));
		void this.render();
	}

	onunload(): void { this.generation++; this.root.empty(); }

	private go(date: string, mode: Mode): void {
		if (!isDateKey(date)) return;
		this.mode = mode;
		this.date = date;
		this.changed?.(date, mode);
		void this.render();
	}

	private async render(): Promise<void> {
		const generation = ++this.generation;
		if (this.content) this.removeChild(this.content);
		const owner = this.content = this.addChild(new Component());
		this.root.empty();
		const top = this.root.createDiv('py-track-top');
		const tools = top.createDiv('py-track-tools');
		const modes = tools.createDiv({ cls: 'py-track-options', attr: { role: 'group', 'aria-label': 'Periode' } });
		for (const [mode, label] of [['day', 'Dag'], ['month', 'Måned'], ['year', 'År']] as const) {
			const button = modes.createEl('button', { type: 'button', text: label, attr: { 'aria-pressed': String(mode === this.mode) } });
			owner.registerDomEvent(button, 'click', () => this.go(this.date, mode));
		}
		const actions = tools.createDiv('py-track-controls');
		if (!this.expanded) {
			const expand = actions.createEl('button', { text: 'Udvid', type: 'button', attr: { title: 'Vis i hele vinduet' } });
			owner.registerDomEvent(expand, 'click', () => new WideTracking(this.plugin, this.date, this.mode).open());
		}
		const settings = actions.createEl('button', { text: 'Tilpas felter', type: 'button' });
		owner.registerDomEvent(settings, 'click', () => new ColumnsModal(this.plugin).open());
		this.navigation(top, owner);
		const year = this.date.slice(0, 4);
		try {
			const data = await this.plugin.mapStore.readTracking(year);
			if (generation !== this.generation) return;
			if (this.mode === 'day') owner.addChild(new DailyFields(this.root, this.plugin, this.date, data.days[this.date] ?? {}));
			else this.table(owner, data);
		} catch (error) {
			if (generation === this.generation) this.root.createEl('p', { text: error instanceof Error ? error.message : 'Kunne ikke hente tracking.', attr: { role: 'alert' } });
		}
	}

	private navigation(top: HTMLElement, owner: Component): void {
		const nav = top.createDiv('py-track-nav');
		const move = (offset: number) => {
			if (this.mode === 'day') return addDays(this.date, offset);
			if (this.mode === 'month') return shiftMonth(this.date, offset);
			return String(Number(this.date.slice(0, 4)) + offset).padStart(4, '0') + '-01-01';
		};
		const arrow = (offset: number) => {
			const date = move(offset);
			const button = nav.createEl('button', { type: 'button', text: offset < 0 ? '←' : '→',
				attr: { 'aria-label': offset < 0 ? 'Forrige periode' : 'Næste periode' } });
			button.disabled = !isDateKey(date);
			owner.registerDomEvent(button, 'click', () => this.go(date, this.mode));
		};
		arrow(-1);
		if (this.mode === 'day') {
			const picker = nav.createEl('input', { type: 'date', attr: { 'aria-label': 'Trackingdato', min: '0001-01-01', max: '9999-12-31' } });
			picker.value = this.date;
			owner.registerDomEvent(picker, 'change', () => this.go(picker.value, 'day'));
		} else nav.createEl('strong', { text: this.mode === 'year' ? this.date.slice(0, 4) : monthLabel(this.date) });
		arrow(1);
		const now = nav.createEl('button', { type: 'button', text: 'I dag' });
		owner.registerDomEvent(now, 'click', () => this.go(today(), 'day'));
	}

	private table(owner: Component, data: TrackingYear): void {
		const year = this.date.slice(0, 4);
		const annual = this.mode === 'year';
		const columns = this.plugin.settings.columns.filter(c => !c.hidden);
		const dates = annual ? MONTHS.map((_, i) => year + '-' + String(i + 1).padStart(2, '0') + '-01') : monthDates(this.date);
		const recorded = Object.entries(data.days).filter(([date]) => annual || date.startsWith(this.date.slice(0, 7)));
		const all = recorded.map(([, row]) => row);
		const report = this.root.createDiv('py-track-report');
		const overview = report.createEl('details', { cls: 'py-track-overview' });
		overview.createEl('summary', { text: annual ? 'Året i tal' : 'Måneden i tal' });
		const list = overview.createEl('dl');
		report.createEl('p', { cls: 'py-track-muted', text: 'Vælg en dato for detaljer. Vaner viser ja ud af antal svar. Kost og noter lægges sammen. Søvnstart viser medianen, øvrige tal gennemsnittet.' });
		const scroll = report.createDiv({ cls: 'py-track-scroll', attr: { role: 'region', tabindex: 0, 'aria-label': 'Power Tracking' } });
		const table = scroll.createEl('table');
		const head = table.createEl('thead');
		const header = head.createEl('tr');
		header.createEl('th', { text: annual ? 'Måned' : 'Dato', attr: { scope: 'col' } });
		for (const { id, label } of columns) {
			const short = defaultColumns.some(c => c.id === id && c.label === label) ? shortLabels[id] : undefined;
			const th = header.createEl('th', { attr: { scope: 'col', title: label, 'aria-label': label } });
			th.createSpan({ text: label });
			if (short) th.createSpan({ text: short, cls: 'py-track-short' });
		}
		// Respect split panes, custom fields and larger UI fonts.
		if (typeof ResizeObserver !== 'undefined') {
			const observer = new ResizeObserver(entries => {
				const width = entries[0]?.contentRect.width ?? 0;
				const em = parseFloat(table.ownerDocument.defaultView?.getComputedStyle(table).fontSize ?? '') || 13;
				report.toggleClass('is-compact', width < (9 + columns.length * 8.5) * em);
				report.toggleClass('is-stacked', width < (9 + columns.length * 5.7) * em);
			});
			observer.observe(report);
			owner.register(() => observer.disconnect());
		}
		const totals = head.createEl('tr');
		totals.createEl('th', { text: annual ? 'Hele året' : 'Hele måneden', attr: { scope: 'row' } });
		for (const column of columns) {
			const text = summary(all, column);
			totals.createEl('td', { text });
			list.createEl('dt', { text: column.label });
			list.createEl('dd', { text });
		}
		const body = table.createEl('tbody');
		dates.forEach((date, index) => {
			const row = body.createEl('tr');
			const text = annual ? MONTHS[index] : new Date(date + 'T12:00:00').toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric' });
			const open = row.createEl('th', { attr: { scope: 'row' } }).createEl('button', { type: 'button', text });
			owner.registerDomEvent(open, 'click', () => this.go(date, annual ? 'month' : 'day'));
			const month: Row[] = annual ? recorded.filter(([d]) => d.startsWith(date.slice(0, 7))).map(([, r]) => r) : [];
			for (const column of columns) {
				const value = valueOf(data.days[date] ?? {}, column);
				const text = annual ? summary(month, column) : formatValue(column.kind, value);
				const cell = row.createEl('td', { text, attr: { title: text, 'data-label': column.label } });
				if (annual ? text === '–' : value === undefined) cell.addClass('py-track-muted');
				if (column.kind === 'text') cell.addClass('py-track-note');
				if (!annual && value === true) cell.addClass('is-yes');
			}
		});
	}
}

class WideTracking extends Modal {
	private panel?: TrackingPanel;
	constructor(private plugin: PowerYouPlugin, private date: string, private mode: Mode) { super(plugin.app); }
	onOpen(): void {
		this.modalEl.addClass('py-track-wide');
		this.setTitle('Power Tracking');
		this.panel = new TrackingPanel(this.contentEl, this.plugin, this.date, this.mode, undefined, true);
		this.panel.load();
	}
	onClose(): void { this.panel?.unload(); }
}

export class TrackingView extends ItemView {
	navigation = true;
	private date = today();
	private mode: Mode = 'day';
	private panel?: TrackingPanel;
	constructor(leaf: WorkspaceLeaf, private plugin: PowerYouPlugin) { super(leaf); }

	getViewType(): string { return TRACKING_VIEW; }
	getDisplayText(): string { return 'Power Tracking'; }
	getIcon(): string { return 'chart-no-axes-combined'; }
	getState(): Record<string, unknown> { return { date: this.date, mode: this.mode }; }

	async setState(state: Record<string, unknown>, result: ViewStateResult): Promise<void> {
		await super.setState(state, result);
		if (state.fromStorage) result.history = false;
		if (typeof state.date === 'string' && isDateKey(state.date)) this.date = state.date;
		if (state.mode === 'day' || state.mode === 'month' || state.mode === 'year') this.mode = state.mode;
		if (this.panel) this.show();
	}

	onOpen(): Promise<void> { this.show(); return Promise.resolve(); }

	private show(): void {
		if (this.panel) this.removeChild(this.panel);
		this.panel = this.addChild(new TrackingPanel(this.contentEl, this.plugin, this.date, this.mode, (date, mode) => {
			this.date = date;
			this.mode = mode;
			void this.app.workspace.requestSaveLayout();
		}));
	}
}
