import { openTasksLabel, tasksOn, type Task } from '../../core/tasks/model';
import { today } from '../../core/data/dates';
import { applyColor, type MapColor } from './colors';
import { dayFromMonth } from './edit';
import { yearMonths, dayLabel, isoWeek, isLegacyTask, monthDates, monthLabel, sortedEvents, type MapMonth } from '../../core/power-map/model';
import type { PlannedItem } from './planning';

type BindDay = (button: HTMLButtonElement, date: string, data: MapMonth) => void;
type BindItem = (row: HTMLElement, date: string, entry: PlannedItem) => void;
const WEEKDAYS = ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'];

function dayButton(parent: HTMLElement, date: string, data: MapMonth, colors: MapColor[], tasks: Task[], bindItem?: BindItem): HTMLButtonElement {
	const day = dayFromMonth(data, date);
	const weekday = new Date(`${date}T12:00:00`).getDay();
	const color = colors.find(color => color.id === day.color);
	const label = `${dayLabel(date)}, uge ${isoWeek(date)}${color ? `, ${color.name}` : ''}`;
	const button = parent.createEl('button', { cls: `pip-map-day pip-map-color-${day.color}${bindItem ? '' : ' pip-map-year-day'}`, attr: {
		type: 'button', 'data-map-date': date, 'data-map-focus': date, 'aria-label': label,
	} });
	if (date === today()) { button.addClass('is-today'); button.setAttribute('aria-current', 'date'); }
	if (weekday === 0 || weekday === 6) button.addClass('is-weekend');
	const heading = button.createSpan({ cls: 'pip-map-day-heading' });
	applyColor(bindItem ? heading : button, color);
	heading.createSpan({ text: String(Number(date.slice(8))), cls: 'pip-map-day-number' });
	if (!bindItem) return button;

	const appointments = day.events.filter(event => !isLegacyTask(event));
	const eventCount = appointments.length === 1 ? '1 aftale' : `${appointments.length} aftaler`;
	const todos = tasksOn(tasks, date);
	const open = todos.filter(task => !task.completed.includes(date)).length +
		day.events.filter(event => isLegacyTask(event) && !event.done).length;
	button.setAttribute('aria-label', `${label}${day.title ? `, ${day.title}` : ''}, ${eventCount}${open ? `, ${openTasksLabel(open)}` : ''}`);
	heading.createEl('strong', { text: day.title, cls: 'pip-map-day-title', attr: { title: day.title } });
	if (open) heading.createSpan({ cls: 'pip-map-task-count', text: `☐ ${open}`, attr: { 'aria-hidden': 'true' } });
	const events = button.createDiv('pip-map-events');
	for (const event of sortedEvents([...day.events, ...todos])) {
		const task = todos.find(item => item === event);
		const checkable = !!task || isLegacyTask(event);
		const done = task ? task.completed.includes(date) : event.done;
		const color = colors.find(color => color.id === event.color);
		const text = [checkable ? (done ? '☑' : '☐') : '', event.time, event.title].filter(Boolean).join(' ');
		const row = events.createDiv({ text, cls: 'pip-map-event', attr: {
			[task ? 'data-map-task' : 'data-map-event']: event.id, title: `${text}${color ? ` · ${color.name}` : ''}`,
		} });
		if (color) { row.addClass('is-colored'); applyColor(row, color); }
		if (done) row.addClass('is-done');
		bindItem(row, date, task ? { kind: 'task', item: task } : { kind: 'event', item: event });
	}
	if (appointments.length) button.createSpan({ text: eventCount, cls: 'pip-map-event-count', attr: { 'data-count': String(appointments.length) } });
	return button;
}

function renderGrid(parent: HTMLElement, date: string, data: MapMonth, colors: MapColor[], bind: BindDay, tasks: Task[] = [], bindItem?: BindItem): void {
	const weekdays = parent.createDiv({ cls: bindItem ? 'pip-map-weekdays' : 'pip-map-year-weekdays', attr: { 'aria-hidden': 'true' } });
	weekdays.createSpan({ text: 'Uge', cls: 'pip-map-week-title' });
	for (const day of WEEKDAYS) weekdays.createSpan({ text: day });
	const grid = parent.createDiv({ cls: bindItem ? 'pip-map-grid' : 'pip-map-year-days', attr: { role: 'group', 'aria-label': monthLabel(date) } });
	const dates = monthDates(date);
	const offset = (new Date(`${dates[0]}T12:00:00`).getDay() + 6) % 7;
	for (let i = 0; i < (bindItem ? offset + dates.length : 42); i++) {
		if (i % 7 === 0) {
			const first = dates[Math.max(0, i - offset)];
			grid.createSpan({ cls: 'pip-map-week-number', text: first ? String(isoWeek(first)) : '', attr: { 'aria-hidden': 'true' } });
		}
		const day = dates[i - offset];
		if (day) bind(dayButton(grid, day, data, colors, tasks, bindItem), day, data);
		else grid.createDiv({ cls: 'pip-map-blank', attr: { 'aria-hidden': 'true' } });
	}
}

export function renderMonth(parent: HTMLElement, date: string, data: MapMonth, colors: MapColor[], bind: BindDay, tasks: Task[], bindItem: BindItem): void {
	renderGrid(parent.createDiv('pip-map-calendar'), date, data, colors, bind, tasks, bindItem);
}

export function renderYear(parent: HTMLElement, year: string, months: MapMonth[], colors: MapColor[], bind: BindDay): void {
	const calendar = parent.createDiv({ cls: 'pip-map-year-calendar', attr: { role: 'group', 'aria-label': `Årsoversigt ${year}` } });
	for (const [index, month] of yearMonths(year).entries()) {
		const data = months[index];
		if (!data) continue;
		const column = calendar.createDiv('pip-map-year-month');
		column.createEl('h3', { text: new Date(`${month}-01T12:00:00`).toLocaleDateString('da-DK', { month: 'long' }) });
		renderGrid(column, month + '-01', data, colors, bind);
	}
}
