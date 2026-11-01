import { addDays, isDateKey } from '../data/dates';

export type DayColor = string;
export interface DayEvent { id: string; title: string; time: string; [key: string]: unknown; }
export interface MapDay { title: string; color: DayColor; events: DayEvent[]; [key: string]: unknown; }
export interface MapMonth { version: 1; days: Record<string, MapDay>; [key: string]: unknown; }
export type HighlightPatch = Partial<Pick<MapDay, 'title' | 'color'>>;
export const emptyDay = (): MapDay => ({ title: '', color: 'none', events: [] });
export const emptyMonth = (): MapMonth => ({ version: 1, days: {} });
export const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

export function parseDay(value: unknown): MapDay {
	if (!isRecord(value) || typeof value.title !== 'string' || value.title.length > 200 ||
		typeof value.color !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(value.color) || !Array.isArray(value.events)) {
		throw new Error('En kalenderdag har ugyldige data. Kontrollér kalendernotens egenskaber.');
	}
	const events: DayEvent[] = value.events.map((event: unknown) => {
		if (!isRecord(event) || typeof event.id !== 'string' || !event.id ||
			typeof event.title !== 'string' || !event.title.trim() || event.title.length > 200 ||
			typeof event.time !== 'string' || (event.time !== '' && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(event.time))) {
			throw new Error('En aftale har ugyldig tekst eller tidspunkt. Brug et tidspunkt som 09:30.');
		}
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
