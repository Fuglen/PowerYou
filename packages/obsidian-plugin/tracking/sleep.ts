import { requestUrl, requireApiVersion, type App } from 'obsidian';
import { today } from '../../core/data/dates';
import { isRecord } from '../../core/power-map/model';
import type { PowerMapStore } from '../power-map/store';
import { clockTime } from '../tasks/time-fields';
import type { Row } from '../../core/tracking/model';

export class SleepError extends Error {}
export interface Connection { url: string; token: string; start: string; end: string; duration: string; }
const key = 'power-you-home-assistant';

export function parseConnection(value: unknown): Connection {
	if (!isRecord(value) || typeof value.url !== 'string' || typeof value.token !== 'string' ||
		!value.token || /\s/.test(value.token)) throw new SleepError('Angiv en adresse og et gyldigt adgangstoken.');
	const url = new URL(value.url);
	if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
		throw new SleepError('Brug kun serveradressen med HTTPS, uden sti eller login.');
	}
	const sensor = (id: unknown) => {
		if (typeof id !== 'string' || !/^sensor\.[a-z0-9_]+$/.test(id)) throw new SleepError('Brug sensorens fulde id fra Home Assistant.');
		return id;
	};
	return { url: url.origin, token: value.token, start: sensor(value.start), end: sensor(value.end),
		duration: value.duration === '' ? '' : sensor(value.duration) };
}

export function sleepEnabled(app: App): boolean {
	try {
		if (requireApiVersion('1.11.4')) return !!app.secretStorage && app.loadLocalStorage(key) === true;
	} catch { /* Keep manual entry available when device storage is unavailable. */ }
	return false;
}

export function connection(app: App): Connection | undefined {
	if (requireApiVersion('1.11.4') && sleepEnabled(app)) {
		const secret = app.secretStorage.getSecret(key);
		if (secret) return parseConnection(JSON.parse(secret));
	}
	return undefined;
}

export function setConnection(app: App, config?: Connection): void {
	if (requireApiVersion('1.11.4')) {
		// Keep the destination and token together, away from synced plugin settings.
		if (!config) app.saveLocalStorage(key, null);
		app.secretStorage.setSecret(key, config ? JSON.stringify(parseConnection(config)) : '');
		if (config) app.saveLocalStorage(key, true);
	} else throw new SleepError('Opdatér Obsidian.');
}

function timestamp(value: unknown): number {
	return typeof value === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
}

function localTime(date: Date): string { return clockTime(date.getHours() * 60 + date.getMinutes()); }

export function sleepRecord(start: unknown, end: unknown, attributes: unknown, date: string, now = Date.now()): Row | undefined {
	const from = timestamp(start);
	const to = timestamp(end);
	if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to > now) return;
	const wake = new Date(to);
	if (wake.toDateString() !== new Date(date + 'T12:00:00').toDateString()) return;
	let onset = from;
	let rise = to;
	let staged = false;
	let outOfBed = false;
	if (isRecord(attributes) && Array.isArray(attributes.stageTypes) && Array.isArray(attributes.stageStartTimes) &&
		Array.isArray(attributes.stageEndTimes)) {
		const asleep: number[] = [];
		const up: number[] = [];
		let lastSleep = 0;
		for (const [index, stage] of attributes.stageTypes.entries()) {
			const a = timestamp(attributes.stageStartTimes[index]);
			const b = timestamp(attributes.stageEndTimes[index]);
			if (!(from <= a && a < b && b <= to)) continue;
			const type = String(stage).trim().toLowerCase().replace(/[ -]+/g, '_').replace(/^stage_type_/, '').replace(/^sleeping_/, '');
			if (['2', '4', '5', '6', 'sleeping', 'unspecified', 'light', 'deep', 'rem'].includes(type)) {
				asleep.push(a);
				lastSleep = Math.max(lastSleep, b);
			} else if (['3', 'out_of_bed', 'awake_out_of_bed'].includes(type)) up.push(a);
		}
		if (asleep.length) {
			staged = true;
			onset = Math.min(...asleep);
			const finalRise = up.sort((a, b) => a - b).find(t => t >= lastSleep);
			if (finalRise !== undefined) { rise = finalRise; outOfBed = true; }
		}
	}
	const elapsed = Math.round((rise - onset) / 60000);
	if (elapsed < 180 || elapsed > 1080) return;
	return { asleep: localTime(new Date(onset)), up: localTime(new Date(rise)), elapsed,
		sleepSource: outOfBed ? 'stages' : staged ? 'onset' : 'session' };
}

export async function fetchSleep(config: Connection, date: string): Promise<Row | undefined> {
	const { url, token, start, end, duration } = parseConnection(config);
	async function read(id: string) {
		const response = await requestUrl({ url: url + '/api/states/' + id, headers: { Authorization: 'Bearer ' + token }, throw: false });
		if (response.status === 401 || response.status === 403) throw new SleepError('Home Assistant afviste adgangstokenet.');
		if (response.status !== 200) throw new SleepError('Kontrollér sensorens id i Home Assistant.');
		const result: unknown = JSON.parse(response.text);
		if (!isRecord(result) || result.entity_id !== id) throw new SleepError('Uventet svar fra Home Assistant.');
		return result;
	}
	const [a, b, stages] = await Promise.all([read(start), read(end), duration ? read(duration) : undefined]);
	return sleepRecord(a.state, b.state, stages?.attributes, date);
}

export class SleepSync {
	private revision = 0;
	private last?: { date: string; until: number; result: Promise<string> };

	constructor(private app: App, private store: PowerMapStore, private changed: (date: string, patch: Row) => void) {}

	reset(): void { this.revision++; this.last = undefined; }

	sync(force = false): Promise<string> {
		const date = today();
		if (!force && this.last?.date === date && this.last.until > Date.now()) return this.last.result;
		const result = this.import(date, force).catch(() => 'Søvn kunne ikke hentes. Kontrollér forbindelsen i indstillingerne.');
		this.last = { date, result, until: Date.now() + 10 * 60000 };
		return result;
	}

	private async import(date: string, force: boolean): Promise<string> {
		const revision = this.revision;
		const config = connection(this.app);
		if (!config) return '';
		const row = (await this.store.readTracking(date.slice(0, 4))).days[date] ?? {};
		const hasStart = row.asleep !== undefined;
		const hasEnd = row.up !== undefined;
		if (hasStart && hasEnd) return 'Dine søvntider er bevaret.';
		if (!force && (hasStart || hasEnd || row.sleepSource === 'manual')) return 'Vælg Hent søvn for at udfylde tomme tider.';
		const patch = await fetchSleep(config, date);
		if (!patch) return 'Ingen ny nattesøvn for i dag. Prøv igen efter synkronisering.';
		if (this.revision !== revision || JSON.stringify(connection(this.app)) !== JSON.stringify(config)) return '';
		// A user may already have tapped “Nu” before the phone finished syncing.
		if (hasStart || hasEnd) {
			if (hasStart) delete patch.asleep;
			if (hasEnd) delete patch.up;
			patch.elapsed = undefined;
			patch.sleepSource = hasStart ? 'imported-end' : 'imported-start';
		}
		await this.store.saveTracking(date, patch, row);
		this.changed(date, patch);
		return 'Søvntider hentet fra Home Assistant.';
	}
}
