import { requestUrl } from 'obsidian';
import { isRecord, shiftMonth } from '../../core/power-map/model';
import { addDays, isDateKey } from '../../core/data/dates';

export const workLabels = {
	office: 'Kontor', remote: 'Fjernarbejde', vacation: 'Ferie', holiday: 'Helligdag', sick: 'Syg',
	away: 'Fravær', mixed: 'Blandet', none: 'Ingen arbejdsdag',
};
export type WorkStatus = keyof typeof workLabels;
export type WorkDays = Record<string, WorkStatus>;
export interface MicrosoftApp { tenant: string; client: string; }
export class GraphError extends Error {}

export function checkApp(config: MicrosoftApp): void {
	const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
	if (!guid.test(config.tenant) || !guid.test(config.client)) throw new GraphError('Angiv både lejer-id og program-id fra Microsoft Entra.');
}

async function auth(config: MicrosoftApp, endpoint: 'devicecode' | 'token', params: Record<string, string>) {
	checkApp(config);
	const response = await requestUrl({
		url: 'https://login.microsoftonline.com/' + config.tenant + '/oauth2/v2.0/' + endpoint,
		method: 'POST', contentType: 'application/x-www-form-urlencoded', throw: false,
		body: new URLSearchParams({ client_id: config.client, ...params }).toString(),
	});
	const data: unknown = JSON.parse(response.text);
	if (!isRecord(data)) throw new GraphError('Microsoft kunne ikke læse programmet.');
	return data;
}

export async function beginLogin(config: MicrosoftApp) {
	const data = await auth(config, 'devicecode', { scope: 'https://graph.microsoft.com/Calendars.Read offline_access' });
	if (typeof data.device_code !== 'string' || typeof data.user_code !== 'string' || typeof data.expires_in !== 'number') {
		throw new GraphError('Microsoft afviste login. Kontrollér programmet og arbejdspladsens regler for enhedskoder.');
	}
	return { device: data.device_code, code: data.user_code, expires: Date.now() + data.expires_in * 1000,
		interval: typeof data.interval === 'number' ? Math.max(5, data.interval) * 1000 : 5000 };
}

export async function redeem(config: MicrosoftApp, grant: { device: string } | { refresh: string }) {
	const data = await auth(config, 'token', 'device' in grant ?
		{ grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: grant.device } :
		{ grant_type: 'refresh_token', refresh_token: grant.refresh });
	if (data.error === 'authorization_pending') return;
	if (typeof data.access_token !== 'string') throw new GraphError('Log ind i Outlook igen, eller kontrollér adgangen med din it-afdeling.');
	const refresh = typeof data.refresh_token === 'string' ? data.refresh_token : 'refresh' in grant ? grant.refresh : '';
	if (!refresh) throw new GraphError('Microsoft gav ikke adgang til at opdatere arbejdsdagene.');
	const lifetime = typeof data.expires_in === 'number' ? data.expires_in * 1000 : 0;
	return { access: data.access_token, refresh, until: Date.now() + lifetime - 60000 };
}

// Graph can return UTC or the work plan's own wall-clock dates. Ends are exclusive.
function boundary(value: unknown, end: boolean): string {
	if (!isRecord(value) || typeof value.dateTime !== 'string') throw new GraphError('Outlook mangler et tidspunkt.');
	const text = value.dateTime;
	if (typeof value.timeZone === 'string' && value.timeZone !== 'UTC' && !/(?:Z|[+-]\d\d:\d\d)$/.test(text)) {
		const date = text.slice(0, 10);
		if (!isDateKey(date)) throw new GraphError('Outlook sendte en ugyldig dato.');
		return end && /^T00:00:00(?:\.0+)?$/.test(text.slice(10)) ? addDays(date, -1) : date;
	}
	const time = new Date(Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(text) ? text : text + 'Z') - (end ? 1 : 0));
	if (!Number.isFinite(time.getTime())) throw new GraphError('Outlook sendte en ugyldig dato.');
	return [time.getFullYear(), time.getMonth() + 1, time.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

function mark(days: WorkDays, month: string, entry: Record<string, unknown>, status: WorkStatus) {
	const from = boundary(entry.start, false);
	const last = boundary(entry.end, true);
	for (let date = from < month + '-01' ? month + '-01' : from; date <= last && date.startsWith(month); date = addDays(date, 1)) {
		days[date] = days[date] && days[date] !== status ? 'mixed' : status;
	}
}

const categories = new Map<string, WorkStatus>([
	['ferie', 'vacation'], ['vacation', 'vacation'], ['annual leave', 'vacation'],
	['helligdag', 'holiday'], ['helligdage', 'holiday'], ['public holiday', 'holiday'], ['holiday', 'holiday'],
	['syg', 'sick'], ['sygdom', 'sick'], ['sygedag', 'sick'], ['sick', 'sick'], ['sick leave', 'sick'],
]);

async function pages(path: string, access: string, process: (entry: Record<string, unknown>) => void) {
	let url = 'https://graph.microsoft.com/v1.0/me/' + path;
	for (let page = 0; page < 50; page++) {
		const response = await requestUrl({ url, headers: { Authorization: 'Bearer ' + access, Prefer: 'outlook.timezone="UTC"' }, throw: false });
		if (response.status !== 200) throw new GraphError('Outlook kunne ikke hentes. Kontrollér arbejdsplan, login og læseadgang.');
		const result: unknown = JSON.parse(response.text);
		if (!isRecord(result) || !Array.isArray(result.value)) break;
		for (const entry of result.value as unknown[]) {
			if (!isRecord(entry)) throw new GraphError('Ugyldig arbejdsplan.');
			process(entry);
		}
		const next = result['@odata.nextLink'];
		if (next === undefined) return;
		if (typeof next !== 'string' || !next.startsWith('https://graph.microsoft.com/v1.0/')) break;
		url = next;
	}
	throw new GraphError('Ufuldstændig arbejdsplan. Tidligere data er bevaret.');
}

export async function workMonth(month: string, access: string, includeCategories: boolean): Promise<WorkDays> {
	const first = month + '-01';
	const start = new Date(first + 'T00:00:00').toISOString();
	const end = new Date(shiftMonth(first, 1) + 'T00:00:00').toISOString();
	const days: WorkDays = {};
	const path = "settings/workHoursAndLocations/occurrencesView(startDateTime='" + start + "',endDateTime='" + end + "')";
	await pages(path + '?$select=start,end,workLocationType', access, entry => {
		const type = entry.workLocationType;
		if (type === 'office' || type === 'remote' || type === 'timeOff') mark(days, month, entry, type === 'timeOff' ? 'away' : type);
	});
	if (includeCategories) {
		const absences: WorkDays = {};
		const query = new URLSearchParams({ startDateTime: start, endDateTime: end, '$filter': 'isAllDay eq true',
			'$select': 'start,end,categories,isAllDay,isCancelled', '$top': '100' });
		await pages('calendar/calendarView?' + query.toString(), access, entry => {
			if (!entry.isAllDay || entry.isCancelled || !Array.isArray(entry.categories)) return;
			for (const label of entry.categories as unknown[]) {
				const type = typeof label === 'string' && categories.get(label.trim().toLowerCase());
				if (type) mark(absences, month, entry, type);
			}
		});
		Object.assign(days, absences);
	}
	return days;
}
