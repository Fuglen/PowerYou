import { getFrontMatterInfo } from 'obsidian';
import { dayBlockStart, dayLanguages, dayOverviewBlock } from '../../core/data/reflections';

export { dayOverviewBlock, journalTemplate } from '../../core/data/reflections';

const OLD_LINKS = '[🗓️ Kalender](https://docs.google.com/spreadsheets/d/1RpVv7hTrpDsabGgkqe3UuzEz4iPx0Ai-LYthKsacQnE/edit?gid=903224565#gid=903224565)   [🎯 Registrering](https://docs.google.com/spreadsheets/d/1JLkNoSHD-9OBTDDtssehd4y2Ryz05Q6nazqPiPi2nUk/edit?gid=1569115609#gid=1569115609)';

export const mapProtocols = ['pip-map', 'power-you-map'] as const;
export const powerMapUrl = (date: string): string => `obsidian://${mapProtocols[0]}?date=${encodeURIComponent(date)}`;
export const powerMapLink = (date: string): string => `[🗺️ PowerMap](${powerMapUrl(date)})`;
export function migrateJournal(content: string, date: string): string {
	const info = getFrontMatterInfo(content);
	if (!info.exists && /^\uFEFF?---[ \t]*\r?\n/.test(content)) return content;
	const start = info.exists ? info.contentStart : content.startsWith('\uFEFF') ? 1 : 0;
	const newline = content.includes('\r\n') ? '\r\n' : '\n';
	const block = dayOverviewBlock(date).replace(/\n/g, newline);
	let body = content.slice(start);
	const panel = /^```power-you\r?\n(?:[^\r\n]*\r?\n)?```(?:\r?\n|$)(?:\r?\n)?/m;
	const hasOverview = dayBlockStart.test(body);
	body = body.replace(panel, hasOverview || body.includes(OLD_LINKS) ? '' : block + newline + newline);
	const oldMapLink = `[🗺️ Power Map](obsidian://${mapProtocols[1]}?date=${encodeURIComponent(date)})`;
	for (const link of [OLD_LINKS, oldMapLink, powerMapLink(date)]) {
		if (body === link || body.startsWith(link + newline)) {
			body = body.slice(link.length).replace(/^(?:\r?\n){1,2}/, '');
		}
	}
	if (!dayBlockStart.test(body)) body = block + newline + newline + body;
	return migrateLists(content.slice(0, start) + body, date, start);
}

// Migrate only the original, contiguous template. Custom lists and notes stay in place.
export function migrateLists(content: string, date: string, start = getFrontMatterInfo(content).contentStart): string {
	const newline = content.includes('\r\n') ? '\r\n' : '\n';
	const language = dayLanguages.find(name => content.startsWith('```' + name, start));
	if (!language) return content;
	const prefix = dayOverviewBlock(date, undefined, language).replace(/\n/g, newline) + newline + newline;
	if (!content.startsWith(prefix, start)) return content;
	const lines = content.slice(start + prefix.length).split(newline);
	if (lines[0] !== '## I dag er jeg taknemmelig for' || lines[4] !== '## Opgaver') return content;
	const review = lines.indexOf('## Hvordan er det gået i dag?', 5);
	if (review < 5 || lines[review + 1] !== '### Sejre' || lines[review + 5] !== '### Forbedringer') return content;
	const rest = lines.slice(review + 9);
	if (rest[0] && !rest[0].startsWith('#')) return content;
	const gratitude = lines.slice(1, 4);
	const wins = lines.slice(review + 2, review + 5);
	const improvements = lines.slice(review + 6, review + 9);
	if (improvements.length !== 3 || ![...gratitude, ...wins, ...improvements].every(line => /^-(?: |$)/.test(line) && !/^- +\[.\] |\[\[|\]\(/.test(line))) return content;
	const items = (list: string[]): string[] => list.map(line => line.slice(2).trim()).filter(Boolean);
	const entries = { gratitude: items(gratitude), wins: items(wins), improvements: items(improvements) };
	const tasks = lines.slice(5, review);
	const untouched = tasks.length === 4 && tasks.slice(0, 3).every(line => line.trimEnd() === '- [ ]') && tasks[3] === '- [ ] Mad til i morgen?';
	const keep = untouched ? rest : [...lines.slice(4, review), ...rest];
	return content.slice(0, start) + dayOverviewBlock(date, entries, language).replace(/\n/g, newline) + newline + newline + keep.join(newline);
}
