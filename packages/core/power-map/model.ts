import type { Schedule } from '../tasks/recurrence';
import { validateIssue, validateLocation } from '../power-map/location';
import { addDays, isDateKey } from '../data/dates';

export type DayColor = string;
export interface DayEvent { schedule?: Schedule; untimed?: boolean; id: string; title: string; time: string; endTime?: string; color?: DayColor; location?: string; issue?: string; done?: boolean; [key: string]: unknown; }
// Older events with an empty time were checkable entries in Huskeliste.
export const isLegacyTask = (event: DayEvent): boolean => !event.time && !event.untimed;
export interface MapDay { title: string; color: DayColor; events: DayEvent[]; [key: string]: unknown; }
export interface MapMonth { version: 1; days: Record<string, MapDay>; [key: string]: unknown; }
export interface MapYear { version: 1; visions: Record<string, string>; [key: string]: unknown; }
export type HighlightPatch = Partial<Pick<MapDay, 'title' | 'color'>>;
export const emptyDay = (): MapDay => ({ title: '', color: 'none', events: [] });
export const emptyMonth = (): MapMonth => ({ version: 1, days: {} });
export const emptyYear = (): MapYear => ({ version: 1, visions: Object.create(null) as Record<string, string> });
export const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
export const isColor = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
export const isTime = (value: unknown): value is string => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export function parseDay(value: unknown): MapDay {
	if (!isRecord(value) || typeof value.title !== 'string' || value.title.length > 200 ||
		!isColor(value.color) || !Array.isArray(value.events)) {
		throw new Error('En kalenderdag har ugyldige data. Kontrollér kalendernotens egenskaber.');
	}
	const events: DayEvent[] = value.events.map((event: unknown) => {
		if (!isRecord(event) || typeof event.id !== 'string' || !event.id ||
			typeof event.title !== 'string' || !event.title.trim() || event.title.length > 200 ||
			(event.time !== '' && !isTime(event.time)) || (event.untimed !== undefined && (event.untimed !== true || event.time !== ''))) {
			throw new Error('En aftale har ugyldig tekst eller tidspunkt. Brug et tidspunkt som 09:30.');
		}
		if (event.endTime !== undefined && event.endTime !== '' &&
			(!isTime(event.endTime) || !event.time || event.endTime <= event.time)) {
			throw new Error('Aftalens sluttid skal ligge efter starttiden på samme dag.');
		}
		if (event.color !== undefined && !isColor(event.color)) throw new Error('En aftale har en ugyldig farve.');
		validateLocation(event.location);
		validateIssue(event.issue);
		if (event.done !== undefined && typeof event.done !== 'boolean') throw new Error('Aftalens status er ugyldig.');
		return { ...event } as DayEvent;
	});
	if (new Set(events.map(event => event.id)).size !== events.length) throw new Error('Aftalerne på en dag skal have forskellige id’er.');
	return { ...value, events } as MapDay;
}

export function parseMonth(value: unknown, month: string): MapMonth {
	if (value === undefined) return emptyMonth();
	if (!isRecord(value) || value.version !== 1 || !isRecord(value.days)) {
		throw new Error('Kalendernoten har et ukendt eller ugyldigt format. Dine data er ikke ændret.');
	}
	const days: Record<string, MapDay> = {};
	for (const [date, day] of Object.entries(value.days)) {
		if (!isDateKey(date) || date.slice(0, 7) !== month) throw new Error('En dato i kalendernoten hører ikke til denne måned.');
		days[date] = parseDay(day);
	}
	return { ...value, version: 1, days };
}

export function parseYear(value: unknown): MapYear {
	if (value === undefined) return emptyYear();
	if (!isRecord(value) || value.version !== 1 || !isRecord(value.visions)) {
		throw new Error('Årsoversigten har et ukendt eller ugyldigt format. Dine data er ikke ændret.');
	}
	const { visions } = emptyYear();
	for (const [color, text] of Object.entries(value.visions)) {
		if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(color) || color === 'none' || typeof text !== 'string' || text.length > 10000) {
			throw new Error('En årlig vision har ugyldige data eller mere end 10.000 tegn.');
		}
		visions[color] = text;
	}
	return { ...value, version: 1, visions };
}

export function isoWeek(date: string): number {
	if (!isDateKey(date)) throw new Error('Vælg en gyldig dato.');
	const thursday = new Date(`${date}T00:00:00Z`);
	thursday.setUTCDate(thursday.getUTCDate() + 3 - (thursday.getUTCDay() + 6) % 7);
	const first = new Date(thursday);
	first.setUTCMonth(0, 1);
	return Math.ceil(((thursday.getTime() - first.getTime()) / 86400000 + 1) / 7);
}

export function yearMonths(year: string): string[] {
	return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);
}

export function monthDates(date: string): string[] {
	const first = date.slice(0, 7) + '-01';
	if (!isDateKey(first)) throw new Error('Vælg en gyldig måned.');
	const last = new Date(`${first}T12:00:00`);
	last.setMonth(last.getMonth() + 1, 0);
	return Array.from({ length: last.getDate() }, (_, index) => first.slice(0, 8) + String(index + 1).padStart(2, '0'));
}

export function shiftMonth(date: string, direction: number): string {
	const first = date.slice(0, 7) + '-01';
	return direction < 0 ? addDays(first, -1).slice(0, 7) + '-01' : addDays(first, 32).slice(0, 7) + '-01';
}

export function dateRange(first: string, last: string): string[] {
	if (!isDateKey(first) || !isDateKey(last)) throw new Error('Vælg gyldige datoer.');
	const [start = '', end = ''] = [first, last].sort();
	const dates = [start];
	while (dates[dates.length - 1] !== end) {
		if (dates.length >= 366) throw new Error('Markér højst 366 dage ad gangen.');
		dates.push(addDays(dates[dates.length - 1] ?? start, 1));
	}
	return dates;
}

export function dayLabel(date: string): string {
	return new Date(`${date}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export const monthLabel = (date: string): string => new Date(`${date.slice(0, 7)}-01T12:00:00`).toLocaleDateString('da-DK', { month: 'long', year: 'numeric' });
export const sortedEvents = (events: DayEvent[]): DayEvent[] => [...events].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
export const fingerprint = (day: MapDay): string => JSON.stringify({ title: day.title, color: day.color, events: day.events });
