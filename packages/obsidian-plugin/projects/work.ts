import { requireApiVersion, type App } from 'obsidian';
import { isColor, isRecord } from '../../core/power-map/model';
import { isDateKey } from '../../core/data/dates';
import { GraphError, redeem, workLabels, workMonth, type MicrosoftApp, type WorkDays, type WorkStatus } from './graph';

const key = 'power-you-work';
interface Month { days: WorkDays; updated: number; }
interface WorkCache {
	color: string;
	categories: boolean;
	online: boolean;
	months: Record<string, Month>;
	corrections: WorkDays;
}

function validDays(input: unknown): input is WorkDays {
	return isRecord(input) && Object.entries(input).every(([day, status]) =>
		isDateKey(day) && typeof status === 'string' && Object.prototype.hasOwnProperty.call(workLabels, status));
}

function load(app: App): WorkCache | undefined {
	if (requireApiVersion('1.11.4')) {
		const value: unknown = app.loadLocalStorage(key);
		if (!isRecord(value) || !isColor(value.color) || !isRecord(value.months) || !validDays(value.corrections)) return;
		for (const [month, data] of Object.entries(value.months)) {
			if (!isDateKey(month + '-01') || !isRecord(data) || !validDays(data.days) || typeof data.updated !== 'number') return;
		}
		return { color: value.color, categories: value.categories === true, online: value.online === true,
			months: value.months as Record<string, Month>, corrections: value.corrections };
	}
	return undefined;
}

export class WorkCalendar {
	private data?: WorkCache;
	private generation = 0;
	private token?: { access: string; until: number };
	private queue: Promise<void> = Promise.resolve();
	private attempts = new Map<string, number>();
	readonly errors = new Map<string, string>();

	constructor(private app: App, private changed: () => void) {
		try { this.data = load(app); } catch { /* Local storage may be unavailable on this device. */ }
	}

	get color() { return this.data?.color; }
	get online() { return !!this.data?.online; }
	get categories() { return !!this.data?.categories; }
	updated(month: string) { return this.data?.months[month]?.updated; }
	explicit(date: string) { return this.data?.corrections[date]; }
	imported(date: string) { return this.data?.months[date.slice(0, 7)]?.days[date]; }
	status(date: string) { return this.explicit(date) ?? this.imported(date); }

	private save(data?: WorkCache) {
		if (requireApiVersion('1.11.4')) this.app.saveLocalStorage(key, data ?? null);
		this.data = data;
		this.changed();
	}

	configure(color: string, categories: boolean, auth?: MicrosoftApp & { refresh: string }): void {
		this.reset();
		if (requireApiVersion('1.11.4')) this.app.secretStorage.setSecret(key, auth ? JSON.stringify(auth) : '');
		this.save({ color, categories, online: !!auth, months: {}, corrections: this.data?.corrections ?? {} });
	}

	clear(): void {
		this.reset();
		this.save();
		if (requireApiVersion('1.11.4')) this.app.secretStorage.setSecret(key, '');
	}

	reset(): void { this.generation++; this.token = undefined; this.attempts.clear(); this.errors.clear(); }

	correct(date: string, status?: WorkStatus): void {
		if (!this.data || !isDateKey(date)) return;
		const corrections = { ...this.data.corrections };
		if (status) corrections[date] = status;
		else delete corrections[date];
		this.save({ ...this.data, corrections });
	}

	refresh(month: string, force = false): Promise<void> {
		if (!this.online || !isDateKey(month + '-01')) return Promise.resolve();
		if (!force && ((this.updated(month) ?? 0) > Date.now() - 3600000 || (this.attempts.get(month) ?? 0) > Date.now() - 300000)) return this.queue;
		this.attempts.set(month, Date.now());
		const generation = this.generation;
		this.queue = this.queue.then(async () => {
			if (generation !== this.generation || !this.data) return;
			const token = await this.accessToken(generation);
			if (generation !== this.generation || !token) return;
			const days = await workMonth(month, token, this.data.categories);
			if (generation !== this.generation) return;
			this.errors.delete(month);
			this.save({ ...this.data, months: { ...this.data.months, [month]: { days, updated: Date.now() } } });
		}).catch((error: unknown) => {
			if (generation !== this.generation) return;
			this.token = undefined;
			this.errors.set(month, error instanceof GraphError ? error.message : 'Kunne ikke kontakte Microsoft. Prøv igen senere.');
			this.changed();
		});
		return this.queue;
	}

	private async accessToken(generation: number): Promise<string | undefined> {
		if (this.token && this.token.until > Date.now()) return this.token.access;
		if (requireApiVersion('1.11.4')) {
			const auth: unknown = JSON.parse(this.app.secretStorage.getSecret(key) ?? 'null');
			if (!isRecord(auth) || typeof auth.client !== 'string' || typeof auth.tenant !== 'string' ||
				typeof auth.refresh !== 'string') throw new GraphError('Log ind i Outlook igen.');
			const config = { client: auth.client, tenant: auth.tenant };
			const token = await redeem(config, { refresh: auth.refresh });
			if (generation !== this.generation || !token) return;
			this.app.secretStorage.setSecret(key, JSON.stringify({ ...config, refresh: token.refresh }));
			this.token = { access: token.access, until: token.until };
			return token.access;
		}
		return undefined;
	}
}
