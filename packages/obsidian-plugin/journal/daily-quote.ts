import { requestUrl, requireApiVersion, type App } from 'obsidian';
import { isRecord } from '../../core/power-map/model';

const cacheKey = 'power-you-daily-quote';
interface Quote { q: string; a: string; }

function parseQuote(value: unknown): Quote | undefined {
	if (!isRecord(value) || typeof value.q !== 'string' || typeof value.a !== 'string') return;
	const q = value.q.trim();
	const a = value.a.trim();
	if (!q || !a || q.length > 500 || a.length > 100 || /zenquotes\.io/i.test(a)) return;
	return { q, a };
}

export class DailyQuote {
	private cached?: { date: string; result: Promise<Quote | undefined>; retryAt?: number };

	async get(app: App, date: string): Promise<Quote | undefined> {
		if (this.cached?.date === date && (!this.cached.retryAt || Date.now() < this.cached.retryAt)) return this.cached.result;
		const result = this.load(app, date);
		this.cached = { date, result };
		const quote = await result;
		if (!quote && this.cached.result === result) this.cached.retryAt = Date.now() + 60_000;
		return quote;
	}

	private async load(app: App, date: string): Promise<Quote | undefined> {
		try {
			// Obsidian before 1.8.7 uses only the in-memory cache.
			const stored: unknown = requireApiVersion('1.8.7') ? app.loadLocalStorage(cacheKey) : undefined;
			if (isRecord(stored) && stored.date === date) {
				const quote = parseQuote(stored);
				if (quote) return quote;
			}
			const response = await requestUrl('https://zenquotes.io/api/today');
			const data: unknown = JSON.parse(response.text);
			const quote = Array.isArray(data) ? parseQuote(data[0]) : undefined;
			if (requireApiVersion('1.8.7') && quote) app.saveLocalStorage(cacheKey, { date, ...quote });
			return quote;
		} catch {
			// The journal remains usable offline, without an empty quote or a notice.
			return undefined;
		}
	}
}
