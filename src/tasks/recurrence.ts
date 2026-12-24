import { isDateKey, MONTHS } from '../data/dates';

export const repeats = { once: 'Gentages ikke', daily: 'Dagligt', weekly: 'Ugentligt', monthly: 'Månedligt',
	ordinal: 'Månedligt på ugedag', yearly: 'Årligt' };
export type Repeat = keyof typeof repeats;
export interface Schedule {
	start: string;
	repeat: Repeat;
	interval?: number;
	weekdays?: number[];
	until?: string;
	count?: number;
	skipped?: string[];
}

export const weekdays = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag'];
export const weekday = (date: string): number => (new Date(date).getUTCDay() + 6) % 7;
const ordinal = (date: string): number => Math.floor((Number(date.slice(8)) - 1) / 7);

export function validDates(value: unknown): value is string[] {
	return Array.isArray(value) && new Set(value).size === value.length && value.every(date => typeof date === 'string' && isDateKey(date));
}

export function validateSchedule(rule: Schedule): void {
	const { start, repeat, interval, weekdays: days, until, count, skipped } = rule;
	if (typeof start !== 'string' || !isDateKey(start) || typeof repeat !== 'string' || !Object.prototype.hasOwnProperty.call(repeats, repeat) ||
		(interval !== undefined && (!Number.isSafeInteger(interval) || interval < 1)) ||
		(count !== undefined && (!Number.isSafeInteger(count) || count < 1 || until !== undefined)) ||
		(days !== undefined && (repeat !== 'weekly' || !Array.isArray(days) || !days.length || new Set(days).size !== days.length ||
			days.some(day => !Number.isInteger(day) || day < 0 || day > 6))) ||
		(skipped !== undefined && !validDates(skipped))) {
		throw new Error('Kontrollér dato, gentagelsesinterval og antal forekomster.');
	}
	if (until !== undefined && (typeof until !== 'string' || !isDateKey(until) || until < start)) {
		throw new Error('Slutdatoen skal ligge på eller efter startdatoen.');
	}
	if (days) {
		const anchor = weekday(start);
		const span = (Date.parse(until ?? '9999-12-31') - Date.parse(start)) / 86400000;
		if (!days.some(day => day - anchor + (day < anchor ? 7 * (interval ?? 1) : 0) <= span)) {
			throw new Error('Ingen valgte ugedage ligger i perioden. Vælg en anden ugedag eller slutdato.');
		}
	}
}

export function occursOn(rule: Schedule, date: string): boolean {
	const { start, repeat, interval = 1, count = Infinity } = rule;
	if (!start || date < start || (rule.until && date > rule.until) || rule.skipped?.includes(date)) return false;
	if (repeat === 'once') return date === start;
	const first = new Date(start);
	const current = new Date(date);
	const days = (current.getTime() - first.getTime()) / 86400000;
	if (repeat === 'daily') return days % interval === 0 && days / interval < count;
	if (repeat === 'weekly') {
		const anchor = weekday(start);
		const selected = rule.weekdays ?? [anchor];
		const day = weekday(date);
		const week = Math.floor((days + anchor) / 7);
		if (week % interval || !selected.includes(day)) return false;
		// Count scheduled slots, excluding weekdays before the start in the first week.
		return week / interval * selected.length + selected.filter(d => d < day).length -
			selected.filter(d => d < anchor).length < count;
	}
	const years = current.getUTCFullYear() - first.getUTCFullYear();
	if (repeat === 'yearly') {
		if (years % interval || date.slice(5) !== start.slice(5)) return false;
		if (start.endsWith('-02-29') && Number.isFinite(count)) {
			let previous = 0;
			for (let y = first.getUTCFullYear(); y < current.getUTCFullYear(); y += interval) {
				if (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) && ++previous >= count) return false;
			}
			return true;
		}
		return years / interval < count;
	}
	const months = years * 12 + current.getUTCMonth() - first.getUTCMonth();
	if (months % interval || months / interval >= count) return false;
	const day = current.getUTCDate();
	current.setUTCMonth(current.getUTCMonth() + 1, 0);
	const last = current.getUTCDate();
	if (repeat === 'ordinal') return weekday(date) === weekday(start) &&
		(ordinal(start) === 4 ? day + 7 > last : ordinal(date) === ordinal(start));
	return day === Math.min(first.getUTCDate(), last);
}

export function repeatLabel(rule: Schedule): string {
	const { start, repeat, interval = 1 } = rule;
	const every = (unit: string) => interval === 1 ? 'Hver ' + unit : `Hver ${interval}. ${unit}`;
	const name = weekdays[weekday(start)];
	switch (repeat) {
		case 'daily': return every('dag');
		case 'weekly': {
			if (!rule.weekdays && interval === 1) return 'Hver ' + name;
			if (interval === 1 && rule.weekdays?.join() === '0,1,2,3,4') return 'Alle hverdage (mandag til fredag)';
			return every('uge') + ' · ' + (rule.weekdays ?? [weekday(start)]).map(d => weekdays[d]).join(', ');
		}
		case 'monthly': {
			const day = Number(start.slice(8));
			return `${every('måned')} den ${day}.${day > 28 ? ' eller sidste dag i kortere måneder' : ''}`;
		}
		case 'ordinal': return `${every('måned')} på den ${['første', 'anden', 'tredje', 'fjerde', 'sidste'][ordinal(start)]} ${name}`;
		case 'yearly': return `${interval === 1 ? 'Årligt' : 'Hvert ' + interval + '. år'} den ${Number(start.slice(8))}. ${MONTHS[Number(start.slice(5, 7)) - 1]}`;
		case 'once': return '';
	}
}
