import { addDays, isDateKey } from '../data/dates';
import { monthDates } from '../power-map/model';
import type { Task } from './model';
import { occursOn, weekday } from './recurrence';

// Jump between active periods, then let the same rules as the calendar select the days.
function* periods(task: Task, from: string): Generator<string[]> {
	const { start, repeat, interval = 1 } = task;
	const end = task.until ?? '9999-12-31';
	if (repeat === 'daily' || repeat === 'weekly') {
		const length = repeat === 'daily' ? 1 : 7;
		const first = length === 1 ? start : addDays(start, -weekday(start));
		const step = length * interval;
		const elapsed = (Date.parse(from) - Date.parse(first)) / 86400000;
		const last = (Date.parse(end) - Date.parse(first)) / 86400000;
		for (let offset = Math.floor(elapsed / step) * step; offset <= last; offset += step) {
			yield Array.from({ length }, (_, i) => addDays(first, offset + i)).filter(isDateKey);
		}
		return;
	}
	const year = Number(start.slice(0, 4));
	const years = Number(from.slice(0, 4)) - year;
	if (repeat === 'yearly') {
		for (let y = year + Math.floor(years / interval) * interval; y <= Number(end.slice(0, 4)); y += interval) {
			const date = String(y).padStart(4, '0') + start.slice(4);
			if (isDateKey(date)) yield [date];
		}
		return;
	}
	const months = 12 * years + Number(from.slice(5, 7)) - Number(start.slice(5, 7));
	const cursor = new Date(start.slice(0, 7) + '-01');
	cursor.setUTCMonth(cursor.getUTCMonth() + Math.floor(months / interval) * interval);
	while (cursor.getTime() <= Date.parse(end)) {
		yield monthDates(cursor.toISOString().slice(0, 10));
		cursor.setUTCMonth(cursor.getUTCMonth() + interval);
	}
}

export function overviewDate(task: Task, today: string): string | undefined {
	if (!task.start) return '';
	if (task.repeat === 'once') return occursOn(task, task.start) ? task.start : undefined;
	const from = task.start > today ? task.start : today;
	if (task.until && task.until < from) return;
	const rule = { ...task, skipped: undefined };
	const excluded = new Set([...task.completed, ...task.skipped ?? []]);
	for (const period of periods(task, from)) {
		const slots = period.filter(date => occursOn(rule, date));
		// A partial first week can have all its chosen weekdays before the start.
		if (!slots.length && !period.includes(task.start)) return;
		const next = slots.find(date => date >= from && !excluded.has(date));
		if (next) return next;
	}
	return undefined;
}
