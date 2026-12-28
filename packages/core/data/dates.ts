function localDate(key: string): Date {
	if (!isDateKey(key)) throw new Error('Vælg en gyldig dato.');
	return new Date(`${key}T12:00:00`);
}

function dateKey(date: Date): string {
	return `${date.getFullYear().toString().padStart(4, '0')}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`;
}

export function today(): string { return dateKey(new Date()); }

export function isDateKey(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
	const parsed = new Date(`${value}T12:00:00`);
	return !Number.isNaN(parsed.getTime()) && dateKey(parsed) === value;
}

export function addDays(key: string, count: number): string {
	const date = localDate(key);
	date.setDate(date.getDate() + count);
	return dateKey(date);
}

export const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

export function journalRelativePath(key: string): string {
	const date = localDate(key);
	const month = MONTHS[date.getMonth()];
	return `${key.slice(0, 4)}/${month}/${key.slice(8)}. ${month} - ${WEEKDAYS[date.getDay()]}.md`;
}

export function legacyRelativePaths(key: string): string[] {
	return [`${key.slice(0, 4)}/${key.slice(5, 7)}/${key}.md`, `${key}.md`];
}

export function dateFromJournalPath(relative: string): string | null {
	const formatted = /^(\d{4})\/([^/]+)\/(\d{2})\. ([^/]+) - ([^/]+)\.md$/.exec(relative);
	if (formatted) {
		const month = MONTHS.indexOf(formatted[2] ?? '') + 1;
		const date = `${formatted[1]}-${String(month).padStart(2, '0')}-${formatted[3]}`;
		return isDateKey(date) && journalRelativePath(date) === relative ? date : null;
	}
	const date = relative.split('/').pop()?.replace(/\.md$/, '') ?? '';
	return isDateKey(date) && legacyRelativePaths(date).includes(relative) ? date : null;
}
