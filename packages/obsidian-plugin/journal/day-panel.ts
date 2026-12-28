import { loadProjects, streamRow } from '../projects/display';
import { workField } from '../projects/work-ui';
import { TrackingPanel } from '../tracking/view';
import { moveItem } from '../power-map/move';
import { Component, debounce, Notice } from 'obsidian';
import type PipPlugin from '../main';
import { applyColor } from '../power-map/colors';
import { locationLink } from '../power-map/location';
import { dayLabel, emptyDay, isLegacyTask, sortedEvents, type DayEvent, type MapDay } from '../../core/power-map/model';
import { addCreateItems, contextMenu } from '../ui/item-menu';
import { dayRows } from '../tasks/agenda';
import { itemTitle, renderTaskRow, taskCheckbox, taskProgress } from '../tasks/rows';
import { ItemModal, type OnSaved } from '../tasks/item-modal';
import { appointmentsOn, openTasksLabel, tasksOn, type Task } from '../../core/tasks/model';
import { HighlightEditor } from '../power-map/highlight';
import { ReflectionPanel, type JournalEntry } from './reflection-panel';
import { DayTimeline } from './day-timeline';

type Mode = 'tracking' | 'schedule' | 'tasks' | 'reflections';
interface PanelOptions {
	journal?: { header: HTMLElement; entry?: JournalEntry };
	tasksVisible?: boolean;
}

export class DayPanel extends Component {
	private generation = 0;
	private closed = false;
	private body!: HTMLElement;
	private schedule?: HTMLButtonElement;
	private list?: HTMLButtonElement;
	private count?: HTMLElement;
	private mode: Mode;
	private create!: HTMLButtonElement;
	private trackingTab?: HTMLButtonElement;
	private tracker?: TrackingPanel;
	private reflect?: HTMLButtonElement;
	private reflections?: ReflectionPanel;
	private highlightEl?: HTMLElement;
	private highlight?: HighlightEditor;
	private content?: Component;
	private scrollTop?: number;
	private refresh = debounce(() => { void this.render(); }, 150, true);

	constructor(private parent: HTMLElement, private plugin: PipPlugin, private date: string, private options: PanelOptions = {}) {
		super();
		this.mode = options.tasksVisible ? 'tasks' : 'schedule';
	}

	onload(): void {
		this.closed = false;
		this.parent.addClass('pip-day-panel');
		const tools = this.parent.createDiv('pip-day-tools');
		const actions = this.options.journal?.header ?? tools;
		this.addTabs(tools, actions);
		this.create = actions.createEl('button', { text: 'Opret', cls: 'mod-cta pip-day-create', type: 'button', attr: { 'aria-label': 'Opret aftale eller opgave' } });
		this.registerDomEvent(this.create, 'click', () => {
			new ItemModal(this.plugin, this.date, { kind: this.mode === 'tasks' ? 'task' : 'event', deferTime: !this.options.journal }, this.created).open();
		});
		if (this.options.journal) this.highlightEl = this.parent.createDiv();
		this.body = this.parent.createDiv('pip-day-body');
		this.body.createEl('p', { text: 'Henter dagen…', cls: 'pip-day-muted' });
		this.registerEvent(this.plugin.mapChanges.on('change', () => this.refresh()));
		this.show(this.mode);
	}

	private addTabs(tools: HTMLElement, actions: HTMLElement): void {
		const modes = tools.createDiv({ cls: 'pip-switch', attr: { role: 'group', 'aria-label': 'Visning for dagen' } });
		this.schedule = modes.createEl('button', { text: this.options.journal ? 'Tidslinje' : 'Aftaler', type: 'button' });
		this.list = modes.createEl('button', { text: 'Huskeliste', type: 'button' });
		this.count = this.list.createSpan({ cls: 'pip-task-count' });
		this.count.hidden = true;
		this.trackingTab = modes.createEl('button', { type: 'button', text: 'Tracking' });
		this.registerDomEvent(this.trackingTab, 'click', () => this.show('tracking'));
		this.registerDomEvent(this.schedule, 'click', () => this.show('schedule'));
		this.registerDomEvent(this.list, 'click', () => this.show('tasks'));
		if (this.options.journal?.entry) {
			this.reflect = modes.createEl('button', { type: 'button', text: 'Refleksion' });
			this.registerDomEvent(this.reflect, 'click', () => this.show('reflections'));
			const later = actions.createEl('button', { type: 'button', text: 'Senere' });
			this.registerDomEvent(later, 'click', () => this.show('schedule'));
			this.reflections = this.addChild(new ReflectionPanel(this.parent, this.plugin, this.date, this.options.journal.entry, () => this.show('reflections'), later));
			if (this.reflections.initial) this.mode = 'reflections';
		}
	}

	private created: OnSaved = (kind, date) => {
		if (!date) new Notice('Opgaven er gemt uden dato i huskelisten.');
		else if (date === this.date) this.mode = kind === 'task' ? 'tasks' : 'schedule';
		else new Notice(`Gemt til ${dayLabel(date)}.`);
	};

	private show(mode: Mode): void {
		if (this.tracker) { this.removeChild(this.tracker); this.tracker = undefined; }
		this.mode = mode;
		if (mode === 'tracking') {
			const root = this.parent.createDiv();
			this.tracker = this.addChild(new TrackingPanel(root, this.plugin, this.date));
			this.tracker.register(() => root.remove());
		}
		this.reflections?.setVisible(mode === 'reflections');
		void this.render();
	}

	private async render(): Promise<void> {
		if (this.closed) return;
		const generation = ++this.generation;
		const writing = this.mode === 'reflections';
		this.schedule?.setAttribute('aria-pressed', String(this.mode === 'schedule'));
		this.list?.setAttribute('aria-pressed', String(this.mode === 'tasks'));
		this.reflect?.setAttribute('aria-pressed', String(writing));
		this.trackingTab?.setAttribute('aria-pressed', String(this.mode === 'tracking'));
		this.create.hidden = this.body.hidden = writing || this.mode === 'tracking';
		if (this.highlightEl) this.highlightEl.hidden = this.mode !== 'schedule';
		if (this.mode === 'tracking') {
			this.scrollTop = this.body.querySelector<HTMLElement>('[data-day-timeline]')?.scrollTop ?? this.scrollTop;
			if (this.content) { this.removeChild(this.content); this.content = undefined; }
			this.body.empty();
			return;
		}
		if (this.mode === 'schedule') loadProjects(this.plugin, this.date.slice(0, 7));
		const [month, list] = await Promise.allSettled([
			this.plugin.mapStore.read(this.date.slice(0, 7)), this.plugin.mapStore.readSchedule(),
		]);
		if (this.closed || generation !== this.generation) return;
		const focus = this.body.ownerDocument.activeElement;
		const key = focus && this.body.contains(focus) ? focus.getAttribute('data-day-focus') : null;
		this.scrollTop = this.body.querySelector<HTMLElement>('[data-day-timeline]')?.scrollTop ?? this.scrollTop;
		if (this.content) this.removeChild(this.content);
		const owner = this.addChild(new Component());
		this.content = owner;
		this.body.empty();
		for (const result of [month, list]) {
			if (result.status === 'rejected') this.body.createEl('p', { cls: 'pip-day-error', attr: { role: 'alert' },
				text: result.reason instanceof Error ? result.reason.message : 'Dagens indhold kunne ikke læses.' });
		}
		const stored = month.status === 'fulfilled' ? month.value.days[this.date] ?? emptyDay() : emptyDay();
		const tasks = list.status === 'fulfilled' ? tasksOn(list.value.tasks, this.date) : [];
		const day = list.status === 'fulfilled' ? { ...stored, events: [...stored.events, ...appointmentsOn(list.value, this.date)] } : stored;
		const untimed = day.events.filter(isLegacyTask);
		if (this.list && this.count) {
			const open = tasks.filter(task => !task.completed.includes(this.date)).length + untimed.filter(event => !event.done).length;
			this.count.hidden = !open;
			this.count.setText(String(open));
			this.list.setAttribute('aria-label', `Huskeliste, ${openTasksLabel(open)}`);
		}
		if (writing) return;
		if (this.mode === 'tasks') {
			this.renderList(owner, tasks, untimed, month.status === 'fulfilled' && list.status === 'fulfilled');
		} else if (month.status === 'fulfilled') {
			this.renderSchedule(owner, day, tasks);
		}
		if (key) Array.from(this.body.querySelectorAll<HTMLElement>('[data-day-focus]'))
			.find(element => element.getAttribute('data-day-focus') === key)?.focus({ preventScroll: true });
	}

	private renderSchedule(owner: Component, day: MapDay, tasks: Task[]): void {
		if (this.highlightEl) {
			if (this.highlight) this.highlight.update(day);
			else this.highlight = this.addChild(new HighlightEditor(this.highlightEl, this.plugin, this.date, day));
		}
		workField(this.body, owner, this.plugin, this.date);
		const streams = this.plugin.twitch?.forDate(this.plugin.settings.mapColors, this.date) ?? [];
		for (const stream of streams) streamRow(this.body, this.plugin, stream);
		const timed = day.events.filter(event => event.time);
		const scheduled = tasks.filter(task => task.time);
		if (this.options.journal) timed.push(...scheduled);
		const untimed = day.events.filter(event => event.untimed);
		for (const event of untimed) this.appointmentRow(owner, event);
		if (!timed.length && !untimed.length && !streams.length) this.body.createEl('p', { text: 'Ingen aftaler planlagt.', cls: 'pip-day-muted' });
		if (this.options.journal) {
			owner.addChild(new DayTimeline(this.body, this.date, timed, this.plugin.settings.mapColors, this.scrollTop,
				(card, event) => {
					const task = scheduled.find(item => item === event);
					const entry = task ? { kind: 'task' as const, item: task } : { kind: 'event' as const, item: event };
					if (task) taskCheckbox(card, owner, this.plugin, this.date, entry);
					itemTitle(card, owner, this.plugin, this.date, entry);
					return !!task;
				}, (event, time) => contextMenu(event, menu => addCreateItems(menu, this.plugin, this.date, { time, saved: this.created })),
				(event, time, end) => {
					const task = scheduled.find(item => item === event);
					void moveItem(this.plugin, task ? { kind: 'task', item: task } : { kind: 'event', item: event }, this.date, this.date, time, end);
				}));
			return;
		}
		for (const event of sortedEvents(timed)) this.appointmentRow(owner, event);
	}

	private appointmentRow(owner: Component, event: DayEvent): void {
		const row = this.body.createDiv('pip-day-row');
		applyColor(row, this.plugin.settings.mapColors.find(color => color.id === event.color));
		const times = row.createDiv('pip-row-time');
		times.createEl('strong', { text: event.time || 'Uden tid' });
		if (event.endTime) times.createSpan({ text: event.endTime });
		itemTitle(row, owner, this.plugin, this.date, { kind: 'event', item: event });
		locationLink(row, event.location, event.issue);
	}

	private renderList(owner: Component, tasks: Task[], untimed: DayEvent[], loaded: boolean): void {
		const rows = dayRows(this.date, tasks, untimed);
		if (rows.length) taskProgress(this.body, rows);
		else if (loaded) this.body.createEl('p', { text: 'Ingen opgaver denne dag.', cls: 'pip-day-muted' });
		for (const row of rows) renderTaskRow(this.body, owner, this.plugin, row);
		if (this.options.journal) {
			const open = this.body.createEl('button', { type: 'button', text: 'Åbn hele huskelisten', cls: 'pip-task-expand',
				attr: { 'data-day-focus': 'open-tasks' } });
			owner.registerDomEvent(open, 'click', () => this.plugin.run(() => this.plugin.openTasks(this.date)));
		}
	}

	onunload(): void { this.closed = true; this.generation++; this.refresh.cancel(); }
}
