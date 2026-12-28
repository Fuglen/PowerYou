import { Component, debounce, ItemView, Notice, setIcon, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import type PipPlugin from '../main';
import { addDays, isDateKey, today } from '../../core/data/dates';
import { dayLabel } from '../../core/power-map/model';
import { MapDrag } from '../power-map/move';
import { newId } from '../power-map/planning';
import { agendaFor, readWeek, type WeekData, type Scope } from './agenda';
import { ItemModal } from './item-modal';
import { projectMenu, projectName, scopeMenu, weekLabel, weekStrip } from './navigation';
import { openTasksLabel } from '../../core/tasks/model';
import { projectRows, renderTaskRow, taskProgress } from './rows';

export const TASK_VIEW = 'power-you-tasks';

export class TaskView extends ItemView {
	navigation = true;
	private date = today();
	private period: Scope = 'day';
	private project = '';
	private generation = 0;
	private data?: WeekData;
	private content?: Component;
	private caption!: HTMLElement;
	private picker!: HTMLInputElement;
	private previous!: HTMLButtonElement;
	private next!: HTMLButtonElement;
	private week!: HTMLElement;
	private errors!: HTMLElement;
	private scopes!: HTMLElement;
	private projects!: HTMLElement;
	private heading!: HTMLElement;
	private quick!: HTMLInputElement;
	private quickProject!: HTMLSelectElement;
	private add!: HTMLButtonElement;
	private search!: HTMLInputElement;
	private status!: HTMLSelectElement;
	private results!: HTMLElement;
	private refresh = debounce(() => { void this.loadWeek(); }, 150, true);
	private filter = debounce(() => this.draw(), 100, true);

	constructor(leaf: WorkspaceLeaf, private plugin: PipPlugin) { super(leaf); }

	getViewType(): string { return TASK_VIEW; }
	getDisplayText(): string { return 'Huskeliste'; }
	getIcon(): string { return 'list-checks'; }
	getState(): Record<string, unknown> { return { date: this.date, scope: this.period }; }
	private get overview(): boolean { return this.period === 'all' || this.period === 'inbox'; }

	async setState(state: Record<string, unknown>, result: ViewStateResult): Promise<void> {
		await super.setState(state, result);
		if (state.fromStorage) result.history = false;
		if (typeof state.date !== 'string' || !isDateKey(state.date)) return;
		this.date = state.date;
		this.period = state.scope === 'all' || state.scope === 'inbox' || state.scope === 'week' ||
			state.scope === 'earlier' || state.scope === 'later' ? state.scope : 'day';
		if (this.picker) {
			this.clearFilters();
			if (this.overview) this.status.value = 'open';
			await this.loadWeek();
		}
	}

	onOpen(): Promise<void> {
		this.contentEl.addClass('pip-task-view');
		const root = this.contentEl.createDiv({ cls: 'pip-task-page', attr: { lang: 'da' } });
		const header = root.createDiv('pip-task-header');
		const brand = header.createDiv('pip-task-brand');
		setIcon(brand.createSpan(), this.getIcon());
		const title = brand.createDiv();
		title.createEl('h1', { text: this.getDisplayText() });
		this.caption = title.createSpan();
		const tools = header.createDiv('pip-task-date');
		this.picker = tools.createEl('input', { type: 'date', attr: { 'aria-label': 'Vis opgaver for dato', min: '0001-01-01', max: '9999-12-31' } });
		const now = tools.createEl('button', { type: 'button', text: 'I dag' });
		const create = tools.createEl('button', { type: 'button', text: 'Opret', cls: 'mod-cta pip-day-create', attr: { 'aria-label': 'Opret opgave med flere valg' } });
		this.registerDomEvent(this.picker, 'change', () => this.go(this.picker.value));
		this.registerDomEvent(now, 'click', () => this.go(today()));
		this.registerDomEvent(create, 'click', () => {
			const color = this.overview ? this.quickProject.value : this.project;
			new ItemModal(this.plugin, this.overview ? '' : this.date, { kind: 'task', preset: { color: color || undefined } }, (kind, date) => {
				if (kind === 'task') {
					this.clearFilters();
					if (date) this.go(date);
					else this.go(this.date, this.overview ? this.period : 'inbox');
				} else new Notice(`Gemt til ${dayLabel(date)}.`);
			}).open();
		});
		const nav = root.createDiv('pip-task-nav');
		this.previous = this.arrow(nav, -7);
		this.week = nav.createDiv({ cls: 'pip-task-week', attr: { role: 'group', 'aria-label': 'Vælg dag' } });
		this.next = this.arrow(nav, 7);
		this.errors = root.createDiv('pip-day-error');
		const layout = root.createDiv('pip-task-layout');
		const side = layout.createDiv('pip-task-side');
		this.scopes = side.createDiv({ cls: 'pip-task-scopes', attr: { role: 'group', 'aria-label': 'Vælg visning' } });
		this.projects = side.createDiv('pip-task-projects');
		const main = layout.createDiv('pip-day-panel');
		this.heading = main.createDiv('pip-task-heading');
		const capture = main.createDiv('pip-task-capture');
		this.quick = capture.createEl('input', { type: 'text', attr: { 'aria-label': 'Ny opgave', maxlength: '200' } });
		this.quickProject = capture.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Projekt til ny opgave' } });
		this.add = capture.createEl('button', { type: 'button', text: 'Tilføj' });
		this.add.disabled = true;
		this.registerDomEvent(this.quick, 'input', () => this.updateAdd());
		this.registerDomEvent(this.quick, 'keydown', event => {
			if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); void this.quickAdd(); }
		});
		this.registerDomEvent(this.add, 'click', () => { void this.quickAdd(); });
		const filters = main.createDiv('pip-task-filters');
		const query = filters.createDiv('pip-task-query');
		setIcon(query.createSpan(), 'search');
		this.search = query.createEl('input', { type: 'search', attr: { placeholder: 'Søg i listen', 'aria-label': 'Søg i listen' } });
		this.status = filters.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Opgavestatus' } });
		for (const [value, text] of [['all', 'Alle opgaver'], ['open', 'Åbne'], ['done', 'Udførte']] as const) {
			this.status.createEl('option', { value, text });
		}
		this.status.value = this.overview ? 'open' : 'all';
		this.registerDomEvent(this.search, 'input', () => this.filter());
		this.registerDomEvent(this.status, 'change', () => this.draw());
		this.results = main.createDiv('pip-task-results');
		this.registerEvent(this.plugin.mapChanges.on('change', () => this.refresh()));
		this.register(() => { this.generation++; this.refresh.cancel(); this.filter.cancel(); root.remove(); });
		return this.loadWeek();
	}

	private arrow(nav: HTMLElement, delta: number): HTMLButtonElement {
		const button = nav.createEl('button', { cls: 'pip-task-icon', type: 'button', attr: { 'aria-label': delta < 0 ? 'Forrige uge' : 'Næste uge' } });
		setIcon(button, delta < 0 ? 'chevron-left' : 'chevron-right');
		this.registerDomEvent(button, 'click', () => this.go(addDays(this.date, delta), this.period));
		return button;
	}

	private go(date: string, scope: Scope = 'day'): void {
		if (!isDateKey(date)) { this.picker.value = this.date; return; }
		this.date = date;
		const changed = scope !== this.period;
		this.period = scope;
		if (changed) {
			this.status.value = this.overview ? 'open' : 'all';
			if (this.overview) this.populateProjects(this.project || 'none');
		}
		void this.app.workspace.requestSaveLayout();
		if (this.data?.dates.includes(date)) this.draw();
		else void this.loadWeek();
	}

	private async loadWeek(): Promise<void> {
		const generation = ++this.generation;
		this.picker.value = this.date;
		this.updateAdd();
		const data = await readWeek(this.plugin.mapStore, this.date);
		if (generation !== this.generation || !data.dates.includes(this.date)) return;
		this.data = data;
		this.populateProjects(this.quickProject.value || this.project || 'none');
		this.errors.empty();
		for (const text of data.errors) this.errors.createEl('p', { text, attr: { role: 'alert' } });
		this.draw();
	}

	private populateProjects(selected: string): void {
		const colors = this.plugin.settings.mapColors;
		this.quickProject.empty();
		this.quickProject.createEl('option', { text: 'Uden projekt', value: 'none' });
		for (const color of colors) {
			if (!color.hidden || color.id === selected) this.quickProject.createEl('option', { text: color.name, value: color.id });
		}
		if (selected !== 'none' && !colors.some(color => color.id === selected)) {
			this.quickProject.createEl('option', { text: projectName(colors, selected), value: selected });
		}
		this.quickProject.value = selected;
	}

	private clearFilters(): void {
		this.project = this.search.value = '';
		this.quickProject.value = 'none';
		this.status.value = 'all';
	}

	private updateAdd(): void {
		this.add.disabled = !this.data?.canAdd || !this.data.dates.includes(this.date) || !this.quick.value.trim() || this.quick.readOnly;
	}

	private async quickAdd(): Promise<void> {
		if (this.add.disabled) return;
		const start = this.overview ? '' : this.date;
		const color = this.overview ? this.quickProject.value : this.project;
		this.quick.readOnly = true;
		this.updateAdd();
		try {
			await this.plugin.mapStore.saveTask({ id: newId(), title: this.quick.value.trim(), time: '', start,
				...(color && color !== 'none' && { color }), ...(!start && { done: false }), repeat: 'once', completed: [] });
			this.quick.value = '';
			this.search.value = '';
			if (this.project !== color) this.project = '';
			if (this.status.value === 'done') this.status.value = 'all';
			this.plugin.mapChanges.trigger('change');
			this.quick.focus();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Opgaven kunne ikke gemmes.');
		} finally { this.quick.readOnly = false; this.updateAdd(); }
	}

	private draw(): void {
		if (!this.data?.dates.includes(this.date)) return;
		const agenda = agendaFor(this.data, this.date);
		this.contentEl.toggleClass('is-overview', this.overview);
		this.picker.value = this.date;
		this.previous.disabled = !isDateKey(addDays(this.date, -7));
		this.next.disabled = !isDateKey(addDays(this.date, 7));
		this.caption.setText(weekLabel(agenda));
		const focus = this.contentEl.ownerDocument.activeElement;
		const key = focus && this.contentEl.contains(focus) ? focus.getAttribute('data-day-focus') : null;
		if (this.content) this.removeChild(this.content);
		const owner = this.content = this.addChild(new Component());
		const drag = new MapDrag(owner, this.plugin, false);
		weekStrip(this.week, owner, agenda, drag, date => this.go(date));
		scopeMenu(this.scopes, owner, agenda, this.period, scope => this.go(this.date, scope));
		const rows = agenda.rows[this.period];
		const colors = this.plugin.settings.mapColors;
		projectMenu(this.projects, owner, rows, colors, this.project, color => {
			this.project = color;
			this.populateProjects(color || 'none');
			this.draw();
		});
		const singles = this.period === 'earlier' || this.period === 'later';
		const day = dayLabel(this.date);
		const title = { day, week: 'Hele ugen', earlier: 'Tidligere opgaver', later: 'Kommende opgaver',
			all: 'Alle opgaver', inbox: 'Uden dato' }[this.period];
		this.heading.empty();
		this.heading.createEl('h2', { text: title });
		if (singles) this.heading.createSpan({ cls: 'pip-day-muted', text: `Åbne enkeltopgaver ${this.period === 'earlier' ? 'før' : 'efter'} ${day}.` });
		this.status.hidden = singles;
		if (this.quick.parentElement) this.quick.parentElement.hidden = singles;
		this.quickProject.hidden = !this.overview;
		this.quick.placeholder = this.overview ? 'Ny opgave uden dato' :
			'Ny opgave til ' + new Date(this.date).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', timeZone: 'UTC' });
		this.updateAdd();

		const query = this.search.value.trim().toLocaleLowerCase('da-DK');
		const matches = rows.filter(({ entry: { item } }) => {
			if (this.project && (item.color ?? 'none') !== this.project) return false;
			const name = colors.find(c => c.id === item.color)?.name;
			return !query || [item.title, item.location, item.issue, name].join(' ').toLocaleLowerCase('da-DK').includes(query);
		});
		if (this.overview) {
			const open = matches.filter(row => !row.done);
			const text = openTasksLabel(open.length) + (this.period === 'all' ? ` · ${open.filter(row => !row.date).length} uden dato` : '');
			this.heading.createSpan({ text, cls: 'pip-day-muted', attr: { role: 'status' } });
		} else if (!singles && matches.length) taskProgress(this.heading, matches);
		const status = this.status.value;
		const visible = singles || status === 'all' ? matches : matches.filter(row => row.done === (status === 'done'));
		this.results.empty();
		if (this.overview) projectRows(this.results, owner, this.plugin, visible, drag);
		else {
			let previous = '';
			for (const row of visible) {
				if (this.period !== 'day' && row.date !== previous) {
					const group = this.results.createEl('h3');
					const link = group.createEl('button', { type: 'button', text: dayLabel(row.date), attr: { 'data-day-focus': 'group-' + row.date } });
					owner.registerDomEvent(link, 'click', () => this.go(row.date));
					previous = row.date;
				}
				renderTaskRow(this.results, owner, this.plugin, row, drag);
			}
		}
		if (!visible.length && !this.data.errors.length) {
			const empty = this.results.createDiv({ cls: 'pip-task-empty', attr: { role: 'status' } });
			const filtered = query || this.project || (!singles && status !== 'all' && rows.length);
			setIcon(empty.createSpan(), filtered ? 'search' : 'list-checks');
			empty.createEl('p', { text: filtered ? 'Ingen opgaver matcher dine filtre.' : this.overview ? 'Skriv din første opgave ovenfor.' : singles ? 'Ingen åbne enkeltopgaver.' :
				this.period === 'day' ? 'Ingen opgaver denne dag.' : 'Ingen opgaver denne uge.' });
			if (filtered) {
				const clear = empty.createEl('button', { text: 'Ryd filtre', type: 'button' });
				owner.registerDomEvent(clear, 'click', () => { this.clearFilters(); this.draw(); this.search.focus(); });
			}
		}
		if (key) {
			const target = Array.from(this.contentEl.querySelectorAll<HTMLElement>('[data-day-focus]'))
				.find(element => element.getAttribute('data-day-focus') === key);
			(target ?? this.results.querySelector('input') ?? this.picker).focus({ preventScroll: true });
		}
	}
}
