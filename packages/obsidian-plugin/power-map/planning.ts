import { addDays, isDateKey } from '../../core/data/dates';
import { appointmentsOn, occursOn, setSingleDate, tasksOn, type Task, type TaskList } from '../../core/tasks/model';
import type { DayEvent, MapDay } from '../../core/power-map/model';

export type PlannedItem = { kind: 'task'; item: Task } | { kind: 'event'; item: DayEvent };
export interface CopiedDay { date: string; day: MapDay; tasks: Task[]; }

export function newId(): string {
	return typeof activeWindow.crypto.randomUUID === 'function' ? activeWindow.crypto.randomUUID()
		: Array.from(activeWindow.crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16)).join('-');
}

export function snapshot(date: string, day: MapDay, list: TaskList): CopiedDay {
	return { date, day: { ...day, events: [...day.events, ...appointmentsOn(list, date)] }, tasks: tasksOn(list.tasks, date) };
}

function singleTask(task: Task, date: string, completed: boolean): Task {
	const next: Task = { ...task, id: newId(), start: date, repeat: 'once', completed: completed ? [date] : [] };
	for (const key of ['until', 'count', 'interval', 'weekdays', 'skipped'] as const) delete next[key];
	return next;
}

export function pastePlan(source: CopiedDay[], targets: string[]): CopiedDay[] {
	const first = source[0];
	const start = targets[0];
	if (!first || !start || source.length > 366 || targets.length > 366) throw new Error('Vælg mellem 1 og 366 dage.');
	if (targets.length > 1 && source.length > 1 && source.length !== targets.length) {
		throw new Error('Vælg én startdag eller samme antal dage som i kopien.');
	}
	return Array.from({ length: Math.max(source.length, targets.length) }, (_, index) => {
		const original = source[index] ?? first;
		const date = targets[index] ?? addDays(start, (Date.parse(original.date) - Date.parse(first.date)) / 86400000);
		if (!isDateKey(date)) throw new Error('Kopien ligger uden for kalenderen.');
		const events = original.day.events.map(event => {
			const copy = { ...event, id: newId() };
			delete copy.schedule;
			delete copy.done;
			return copy;
		});
		return { date, day: { title: original.day.title, color: original.day.color, events },
			tasks: original.tasks.map(task => singleTask(task, date, false)) };
	});
}

export function mergeDay(current: MapDay, copy: MapDay): MapDay {
	return { ...current, title: current.title || copy.title, color: current.color === 'none' ? copy.color : current.color,
		events: [...current.events, ...copy.events] };
}

// Keep a moved occurrence and its exception in the same Huskeliste write.
export function moveScheduled(list: TaskList, entry: PlannedItem, from: string, to: string, time: string, endTime?: string): void {
	const original = entry.item;
	const items = entry.kind === 'task' ? list.tasks : list.appointments ?? [];
	const index = items.findIndex(item => item.id === original.id);
	const saved = items[index];
	const schedule = entry.kind === 'task' ? entry.item : entry.item.schedule;
	if (!schedule || !occursOn(schedule, from) || JSON.stringify(saved) !== JSON.stringify(original)) {
		throw new Error('Posten er ændret. Prøv igen.');
	}
	if (entry.kind === 'task') {
		const task = entry.item;
		if (task.repeat === 'once') {
			list.tasks[index] = setSingleDate(task, to, time);
		} else {
			list.tasks[index] = { ...task, skipped: [...task.skipped ?? [], from] };
			list.tasks.push({ ...singleTask(task, to, task.completed.includes(from)), time });
		}
	} else {
		const event = entry.item;
		if (!list.appointments) throw new Error('Aftaleserien findes ikke.');
		const next = { ...event, time, schedule: { start: to, repeat: 'once' as const } };
		if (endTime) next.endTime = endTime;
		if (schedule.repeat === 'once') list.appointments[index] = next;
		else {
			list.appointments[index] = { ...event, schedule: { ...schedule, skipped: [...schedule.skipped ?? [], from] } };
			list.appointments.push({ ...next, id: newId() });
		}
	}
}
