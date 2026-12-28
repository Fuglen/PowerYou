import { addDays, isDateKey, today } from '../../core/data/dates';
import { isLegacyTask, type DayEvent, type MapDay } from '../../core/power-map/model';
import type { PlannedItem } from '../power-map/planning';
import type { PowerMapStore } from '../power-map/store';
import { taskDone, tasksOn, type Task } from '../../core/tasks/model';
import { overviewDate } from '../../core/tasks/overview';
import { weekday } from '../../core/tasks/recurrence';

export type Scope = 'all' | 'inbox' | 'day' | 'week' | 'earlier' | 'later';
export interface TaskRow { date: string; entry: PlannedItem; done: boolean; }

function taskRow(task: Task, date: string): TaskRow {
	return { date, entry: { kind: 'task', item: task }, done: taskDone(task, date) };
}

export function dayRows(date: string, tasks: Task[], legacy: DayEvent[]): TaskRow[] {
	return [
		...tasks.map(task => taskRow(task, date)),
		...legacy.map((item): TaskRow => ({ date, entry: { kind: 'event', item }, done: !!item.done })),
	].sort((a, b) => Number(a.done) - Number(b.done));
}

export function weekDates(date: string): string[] {
	const offset = weekday(date);
	return Array.from({ length: 7 }, (_, index) => addDays(date, index - offset)).filter(isDateKey);
}

export async function readWeek(store: PowerMapStore, date: string) {
	const dates = weekDates(date);
	const months = [...new Set(dates.map(day => day.slice(0, 7)))];
	const [list, ...calendars] = await Promise.allSettled([store.readTasks(), ...months.map(month => store.read(month))] as const);
	const errors: string[] = [];
	const days: Record<string, MapDay> = {};
	for (const result of [list, ...calendars]) {
		if (result.status === 'rejected') errors.push(result.reason instanceof Error ? result.reason.message : 'Kunne ikke hente opgaver.');
	}
	for (const calendar of calendars) {
		if (calendar.status === 'fulfilled') Object.assign(days, calendar.value.days);
	}
	const tasks = list.status === 'fulfilled' ? list.value : [];
	const week = dates.flatMap(day => dayRows(day, tasksOn(tasks, day), days[day]?.events.filter(isLegacyTask) ?? []));
	const now = today();
	const all = tasks.flatMap(task => {
		const next = overviewDate(task, now);
		return next === undefined ? [] : [taskRow(task, next)];
	}).sort((a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date) ||
		(a.entry.item.time || '99:99').localeCompare(b.entry.item.time || '99:99'));
	const singles = all.filter(row => row.date && !row.done && row.entry.item.repeat === 'once');
	return { dates, errors, canAdd: list.status === 'fulfilled', week, singles, all, inbox: all.filter(row => !row.date) };
}

export type WeekData = Awaited<ReturnType<typeof readWeek>>;

export function agendaFor({ dates, week, singles, all, inbox }: WeekData, date: string) {
	return { date, dates, rows: {
		all, inbox, day: week.filter(row => row.date === date), week,
		earlier: singles.filter(row => row.date < date), later: singles.filter(row => row.date > date),
	} };
}

export type Agenda = ReturnType<typeof agendaFor>;
