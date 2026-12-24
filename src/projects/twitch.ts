import { requestUrl } from 'obsidian';
import type { MapColor } from '../power-map/colors';

export interface Stream {
	start: number;
	end: number;
	title: string;
	channel: string;
	color: string;
}
export function twitchId(input: string): string {
	const value = input.trim();
	if (/^[1-9]\d{0,19}$/.test(value)) return value;
	try {
		const url = new URL(value);
		const id = url.searchParams.get('broadcaster_id') ?? '';
		if (url.hostname === 'api.twitch.tv' && url.pathname === '/helix/schedule/icalendar' && /^[1-9]\d{0,19}$/.test(id)) return id;
	} catch { /* Show the same hint for an incomplete link or channel name. */ }
	throw new Error('Indsæt Twitch-kalenderens abonnementslink eller kanalens numeriske id.');
}
export const feedUrl = (id: string) => 'https://api.twitch.tv/helix/schedule/icalendar?broadcaster_id=' + twitchId(id);
export const channelUrl = (stream: Stream) => 'https://www.twitch.tv/' + encodeURIComponent(stream.channel) + '/schedule';

export function dateOf(time: number): string {
	const d = new Date(time);
	return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

const clock = new Intl.DateTimeFormat('da-DK', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function streamTime(stream: Stream): string {
	return clock.format(stream.start) + '–' + clock.format(stream.end) + (dateOf(stream.start) !== dateOf(stream.end) ? ' (+1)' : '');
}

// Advance the wall clock before converting to UTC, so the stream keeps its local hour across DST.
function instant(line: string, zones: Map<string, Intl.DateTimeFormat>, days = 0): number {
	const match = /^(?:;TZID="?\/?([^":;]+)"?)?:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(line);
	if (!match) throw new Error('Ukendt tidsformat i Twitch-kalenderen.');
	const [, , year, month, day, hour, minute, second] = match;
	const target = Date.parse(year + '-' + month + '-' + day + 'T' + hour + ':' + minute + ':' + second + 'Z') + days * 86400000;
	if (!Number.isFinite(target)) throw new Error('Ukendt dato i Twitch-kalenderen.');
	const zone = match[1];
	if (match[8] || zone === 'UTC') return target;
	if (!zone) throw new Error('Twitch-kalenderen mangler en tidszone.');
	let fmt = zones.get(zone);
	if (!fmt) {
		fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
			hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
		zones.set(zone, fmt);
	}
	let time = target;
	for (let i = 0; i < 3; i++) {
		const local = Date.parse(fmt.format(time).replace(' ', 'T') + 'Z');
		if (target === local) return time;
		time += target - local;
	}
	throw new Error('Twitch-tidspunktet kunne ikke omregnes.');
}

function unescapeText(text: string): string {
	return text.replace(/\\([nN,;\\])/g, (_, c: string) => /[nN]/.test(c) ? ' ' : c).trim();
}

function weeklyOffsets(rule: string, start: string, year: number, zones: Map<string, Intl.DateTimeFormat>): number[] {
	const options = new URLSearchParams(rule.replace(/;/g, '&'));
	const interval = Number(options.get('INTERVAL') ?? 1);
	const count = Number(options.get('COUNT') ?? Infinity);
	const untilText = options.get('UNTIL');
	const until = untilText ? instant(':' + untilText, zones) : Infinity;
	if (options.get('FREQ') !== 'WEEKLY' || !Number.isSafeInteger(interval) || interval < 1) {
		throw new Error('Ukendt gentagelse i Twitch-kalenderen.');
	}
	const date = /:(\d{4})(\d{2})(\d{2})T/.exec(start);
	if (!date) throw new Error('Ugyldig startdato.');
	const anchor = Date.parse(date[1] + '-' + date[2] + '-' + date[3] + 'T00:00:00Z');
	const offset = (new Date(anchor).getUTCDay() + 6) % 7;
	const names = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
	const days = options.get('BYDAY')?.split(',').map(d => names.indexOf(d)).sort() ?? [offset];
	if (days.includes(-1)) throw new Error('Ukendt ugedag i Twitch-kalenderen.');
	const first = Math.floor((Date.UTC(year, 0, 1) - anchor) / 86400000) - 2;
	const last = first + 370;
	const result: number[] = [];
	for (let week = Math.max(0, Math.floor(first / (7 * interval))); week * 7 * interval - offset <= last; week++) {
		for (const [i, weekday] of days.entries()) {
			const n = week * 7 * interval + weekday - offset;
			if (n < 0 || n < first || n > last) continue;
			if (week * days.length + i - days.filter(d => d < offset).length >= count) return result;
			if (until !== Infinity && instant(start, zones, n) > until) return result;
			result.push(n);
		}
	}
	return result;
}

export function parseStreams(text: string, color: string, year = new Date().getFullYear()): Stream[] {
	const calendar = text.replace(/\r?\n[ \t]/g, '').replace(/\r/g, '');
	if (!calendar.includes('BEGIN:VCALENDAR\n') || !calendar.includes('END:VCALENDAR')) throw new Error('Ugyldig Twitch-kalender.');
	const name = /^(?:NAME|X-WR-CALNAME):([a-z0-9_]{1,25})$/im.exec(calendar)?.[1] ?? '';
	const zones = new Map<string, Intl.DateTimeFormat>();
	const streams: Stream[] = [];
	for (const block of calendar.split('\nBEGIN:VEVENT\n').slice(1)) {
		const event = block.split('\nEND:VEVENT')[0] ?? '';
		if (/^STATUS:CANCELLED$/m.test(event)) continue;
		const from = /^DTSTART(.*)$/m.exec(event)?.[1] ?? '';
		const to = /^DTEND(.*)$/m.exec(event)?.[1] ?? '';
		const rule = /^RRULE:(.*)$/m.exec(event)?.[1];
		const offsets = rule ? weeklyOffsets(rule, from, year, zones) : [0];
		const excluded = new Set<number>();
		for (const match of event.matchAll(/^EXDATE([^:]*):(.+)$/gm)) {
			for (const value of match[2]?.split(',') ?? []) excluded.add(instant(match[1] + ':' + value, zones));
		}
		const title = unescapeText(/^SUMMARY:(.*)$/m.exec(event)?.[1] ?? '') || 'Stream';
		const game = unescapeText(/^CATEGORIES:(.*)$/m.exec(event)?.[1] ?? '');
		for (const days of offsets) {
			const start = instant(from, zones, days);
			if (excluded.has(start)) continue;
			const end = instant(to, zones, days);
			if (end > start) streams.push({ start, end, title: (game && game !== title ? title + ' · ' + game : title).slice(0, 250), channel: name, color });
		}
	}
	return streams.sort((a, b) => a.start - b.start);
}

interface Feed {
	id: string;
	updated: number;
	text: string;
	indexes: Map<number, Map<string, Stream[]>>;
	pending?: Promise<void>;
	error?: string;
}

function index(text: string, color: string, year: number) {
	const dates = new Map<string, Stream[]>();
	for (const stream of parseStreams(text, color, year)) {
		const date = dateOf(stream.start);
		const entries = dates.get(date) ?? [];
		entries.push(stream);
		dates.set(date, entries);
	}
	return dates;
}

export class TwitchFeeds {
	private feeds = new Map<string, Feed>();
	constructor(private changed: () => void) {}

	read(color: MapColor) {
		const feed = this.feeds.get(color.id);
		return feed?.id === color.twitch ? feed : undefined;
	}

	forDate(colors: MapColor[], date: string): Stream[] {
		const year = Number(date.slice(0, 4));
		const result: Stream[] = [];
		for (const c of colors) {
			if (!c.twitch) continue;
			const feed = this.read(c);
			if (!feed?.text) continue;
			if (!feed.indexes.has(year)) {
				try {
					if (feed.indexes.size >= 4) feed.indexes.clear();
					feed.indexes.set(year, index(feed.text, c.id, year));
				} catch { feed.error = 'Kunne ikke læse årets streamplan.'; continue; }
			}
			result.push(...feed.indexes.get(year)?.get(date) ?? []);
		}
		return result.sort((a, b) => a.start - b.start);
	}

	async refresh(colors: MapColor[], force = false): Promise<void> {
		await Promise.all(colors.map(async color => {
			if (!color.twitch) return;
			const current = this.read(color);
			if (current?.pending) return current.pending;
			if (!force && current && Date.now() - current.updated < (current.error ? 60000 : 3600000)) return;
			const feed: Feed = current ?? { id: color.twitch, updated: 0, text: '', indexes: new Map() };
			this.feeds.set(color.id, feed);
			feed.pending = this.load(feed.id).then(text => {
				const year = new Date().getFullYear();
				feed.indexes = new Map([[year, index(text, color.id, year)]]);
				feed.text = text;
				delete feed.error;
			}).catch(() => {
				feed.error = 'Kunne ikke opdatere Twitch. Kontrollér kanalens id og forbindelsen.';
			}).finally(() => {
				delete feed.pending;
				feed.updated = Date.now();
				this.changed();
			});
			return feed.pending;
		}));
	}

	private async load(id: string): Promise<string> {
		const response = await requestUrl({ url: feedUrl(id), throw: false });
		if (response.status !== 200 || response.text.length > 4000000) throw new Error('Twitch kunne ikke hentes.');
		return response.text;
	}
}
