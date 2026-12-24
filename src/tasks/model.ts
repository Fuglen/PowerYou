import { occursOn, validDates, validateSchedule, type Schedule } from './recurrence';
export { occursOn, repeatLabel } from './recurrence';
import { isColor, isLegacyTask, isRecord, isTime, parseDay, emptyDay, type DayEvent } from '../power-map/model';
import { validateIssue, validateLocation } from '../power-map/location';

export interface Task extends Schedule {
	[key: string]: unknown;
	id: string;
	title: string;
	time: string;
	location?: string;
	issue?: string;
	color?: string;
	// Undated tasks use an empty start and a single checkbox, independent of calendar days.
	done?: boolean;
	completed: string[];
}
export interface TaskList { version: 1; tasks: Task[]; appointments?: DayEvent[]; }

export function taskDone(task: Task, date: string): boolean {
	return task.start ? task.completed.includes(date) : !!task.done;
}

export function setSingleDate(task: Task, start: string, time = ''): Task {
	const done = taskDone(task, task.start);
	const next = { ...task, start, time: start ? time : '', completed: start && done ? [start] : [] };
	if (start) delete next.done;
	else next.done = done;
	return next;
}

export function parseTasks(value: unknown): TaskList {
	if (value === undefined) return { version: 1, tasks: [] };
	if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.tasks)) {
		throw new Error('Huskelisten har et ukendt format. Kontrollér egenskaberne i Huskeliste.md.');
	}
	const { inbox = [], ...data } = value;
	if (!Array.isArray(inbox) || inbox.some(item => !isRecord(item) || item.start !== '')) {
		throw new Error('Kontrollér opgaver uden dato i Huskeliste.md.');
	}
	const items: unknown[] = value.tasks.concat(inbox);
	const tasks = items.map((task): Task => {
		if (!isRecord(task) || typeof task.id !== 'string' || !task.id || typeof task.title !== 'string' ||
			!task.title.trim() || task.title.length > 200 ||
			(task.time !== '' && !isTime(task.time)) || !validDates(task.completed)) {
			throw new Error('En opgave har ugyldige data. Kontrollér titel, dato og gentagelse.');
		}
		if (task.start === '') {
			if (task.repeat !== 'once' || task.time !== '' || typeof task.done !== 'boolean' ||
				task.completed.length || ['interval', 'weekdays', 'count', 'until', 'skipped'].some(key => task[key] !== undefined)) {
				throw new Error('En opgave uden dato kan ikke have tidspunkt eller gentagelse.');
			}
		} else validateSchedule(task as Task);
		validateLocation(task.location);
		validateIssue(task.issue);
		if (task.color !== undefined && !isColor(task.color)) throw new Error('En opgave har en ugyldig projektfarve.');
		return { ...task } as Task;
	});
	if (new Set(tasks.map(task => task.id)).size !== tasks.length) throw new Error('Opgaver skal have forskellige id’er.');
	if (value.appointments !== undefined) {
		const { events } = parseDay({ ...emptyDay(), events: value.appointments });
		for (const event of events) {
			if (isLegacyTask(event) || !isRecord(event.schedule)) throw new Error('Aftaleserien mangler tidspunkt eller gentagelse.');
			validateSchedule(event.schedule);
		}
		return { ...data, version: 1, tasks, appointments: events };
	}
	return { ...data, version: 1, tasks };
}

export function openTasksLabel(count: number): string {
	return count === 1 ? '1 åben opgave' : `${count} åbne opgaver`;
}

export function tasksOn(tasks: Task[], date: string): Task[] {
	return tasks.filter(task => occursOn(task, date)).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

export function appointmentsOn(list: TaskList, date: string): DayEvent[] {
	return list.appointments?.filter(event => event.schedule && occursOn(event.schedule, date)) ?? [];
}
