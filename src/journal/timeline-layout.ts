import { sortedEvents, type DayEvent } from '../power-map/model';

export const timeMinutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export interface TimelineEvent {
	event: DayEvent;
	start: number;
	end: number;
	column: number;
	columns: number;
}

export function layoutEvents(events: DayEvent[]): TimelineEvent[] {
	const result: TimelineEvent[] = [];
	let group: TimelineEvent[] = [];
	let ends: number[] = [];
	let groupEnd = 0;
	const finishGroup = (): void => { for (const item of group) item.columns = ends.length; };
	for (const event of sortedEvents(events.filter(event => event.time))) {
		const start = timeMinutes(event.time);
		// Older appointments have no end time; use a 30-minute display slot without changing their data.
		const end = event.endTime ? timeMinutes(event.endTime) : Math.min(start + 30, 1440);
		if (start >= groupEnd) { finishGroup(); group = []; ends = []; }
		let column = ends.findIndex(end => end <= start);
		if (column < 0) column = ends.length;
		ends[column] = end;
		groupEnd = Math.max(groupEnd, end);
		const item = { event, start, end, column, columns: 1 };
		group.push(item);
		result.push(item);
	}
	finishGroup();
	return result;
}
