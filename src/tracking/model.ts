import { isDateKey } from '../data/dates';
import { isRecord, isTime } from '../power-map/model';
import { timeMinutes } from '../journal/timeline-layout';
import { clockTime } from '../tasks/time-fields';

export const types = {
	yes: 'Ja eller nej', percent: 'Procent', number: 'Tal', time: 'Tidspunkt', timer: 'Minutter og sekunder',
	diet: 'Kost (1–3)', text: 'Tekst', sleep: 'Beregnet søvn',
};
export type Kind = keyof typeof types;
export interface Column { id: string; label: string; kind: Kind; hidden?: boolean; }

export const defaultColumns: Column[] = [
	{ id: 'asleep', label: 'Faldt i søvn', kind: 'time' },
	{ id: 'up', label: 'Stod op', kind: 'time' },
	{ id: 'sleep', label: 'Søvnlængde', kind: 'sleep' },
	{ id: 'mood', label: 'Morgenform', kind: 'percent' },
	{ id: 'map', label: 'Set Power Map', kind: 'yes' },
	{ id: 'book', label: 'Læst i en bog', kind: 'yes' },
	{ id: 'workout', label: 'Trænet mindst 30 min.', kind: 'yes' },
	{ id: 'diet', label: 'Kost', kind: 'diet' },
	{ id: 'performance', label: 'Arbejdsindsats', kind: 'percent' },
	{ id: 'plan', label: 'Planlagt morgendagen i 30 min.', kind: 'yes' },
	{ id: 'meditation', label: 'Meditation', kind: 'timer' },
	{ id: 'notes', label: 'Noter', kind: 'text' },
];

export function parseColumns(value: unknown): Column[] {
	if (!Array.isArray(value) || !value.length || value.length > 50) throw new Error('Vælg mellem 1 og 50 felter.');
	const ids = new Set<string>();
	const columns = value.map((column: unknown): Column => {
		if (!isRecord(column) || typeof column.id !== 'string' || !/^[a-z][a-z0-9-]{0,80}$/.test(column.id) ||
			ids.has(column.id) || typeof column.label !== 'string' || !column.label.trim() || column.label.length > 60 ||
			typeof column.kind !== 'string' || !Object.prototype.hasOwnProperty.call(types, column.kind)) {
			throw new Error('Giv hvert felt et navn på højst 60 tegn.');
		}
		const base = defaultColumns.find(c => c.id === column.id);
		if (base ? column.kind !== base.kind : !column.id.startsWith('custom-') || column.kind === 'sleep') throw new Error('Ugyldig felttype.');
		ids.add(column.id);
		return { id: column.id, label: column.label.trim(), kind: column.kind as Kind, hidden: column.hidden === true };
	});
	if (columns.every(c => c.hidden)) throw new Error('Vis mindst ét felt.');
	return columns;
}

export type Value = string | number | boolean;
export type Row = Partial<Record<string, Value>>;
export interface TrackingYear { version: 1; days: Record<string, Row>; }

export function validValue(kind: Kind, value: unknown): boolean {
	switch (kind) {
		case 'yes': return typeof value === 'boolean';
		case 'time': return isTime(value);
		case 'percent': return typeof value === 'number' && value >= 0 && value <= 100;
		case 'timer': return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 600000;
		case 'diet': return value === 1 || value === 2 || value === 3;
		case 'number': return Number.isFinite(value);
		case 'text': return typeof value === 'string' && value.length <= 4000;
		case 'sleep': return false;
	}
}

export function parseTracking(value: unknown, year: string): TrackingYear {
	if (value === undefined) return { version: 1, days: {} };
	const invalid = new Error('Kontrollér datoer og værdier i Power Tracking.md. Ingen data blev ændret.');
	if (!isRecord(value) || value.version !== 1 || !isRecord(value.days)) throw invalid;
	for (const [date, row] of Object.entries(value.days)) {
		if (!date.startsWith(year + '-') || !isDateKey(date) || !isRecord(row)) throw invalid;
		for (const [id, field] of Object.entries(row)) {
			const base = defaultColumns.find(c => c.id === id);
			if (base ? !validValue(base.kind, field) : !(typeof field === 'boolean' || typeof field === 'string' || Number.isFinite(field))) throw invalid;
		}
		if (row.elapsed !== undefined && (typeof row.elapsed !== 'number' || !Number.isInteger(row.elapsed) || row.elapsed <= 0 || row.elapsed > 1440)) throw invalid;
	}
	return value as unknown as TrackingYear;
}

export function sleepMinutes(row: Row): number | undefined {
	if (!isTime(row.asleep) || !isTime(row.up)) return;
	if (typeof row.elapsed === 'number') return row.elapsed;
	return (timeMinutes(row.up) - timeMinutes(row.asleep) + 1440) % 1440;
}

export function valueOf(row: Row, column: Column): Value | undefined {
	return column.kind === 'sleep' ? sleepMinutes(row) : row[column.id];
}

export function formatValue(kind: Kind, value?: Value): string {
	if (value === undefined) return '–';
	if (typeof value === 'boolean') return value ? 'Ja' : 'Nej';
	if (typeof value === 'string') return value;
	if (kind === 'timer') return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
	if (kind === 'sleep') return `${Math.floor(value / 60)} t. ${value % 60} min.`;
	return value.toLocaleString('da-DK', { maximumFractionDigits: 1 }) + (kind === 'percent' ? ' %' : '');
}

export function summary(rows: Row[], column: Column): string {
	const values = rows.map(row => valueOf(row, column)).filter((v): v is Value => v !== undefined);
	if (!values.length) return '–';
	if (column.kind === 'yes') return `${values.filter(v => v === true).length}/${values.length}`;
	if (column.kind === 'text') return String(values.length);
	if (column.kind === 'time') {
		const times = values.filter(isTime).map(timeMinutes);
		if (!times.length) return '–';
		if (column.id === 'asleep') {
			// Center nights around midnight so 23:30 and 00:30 have a median of 00:00.
			const sorted = times.map(t => t < 720 ? t + 1440 : t).sort((a, b) => a - b);
			const middle = (sorted.length - 1) / 2;
			return clockTime(Math.round(((sorted[Math.floor(middle)] ?? 0) + (sorted[Math.ceil(middle)] ?? 0)) / 2) % 1440);
		}
		return clockTime(Math.round(times.reduce((a, b) => a + b, 0) / times.length));
	}
	const numbers = values.filter((v): v is number => typeof v === 'number');
	if (!numbers.length) return '–';
	const sum = numbers.reduce((a, b) => a + b, 0);
	const average = sum / numbers.length;
	return formatValue(column.kind, column.kind === 'diet' ? sum :
		column.kind === 'sleep' || column.kind === 'timer' ? Math.round(average) : average);
}
