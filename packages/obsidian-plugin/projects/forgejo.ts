import { Component, Modal, requestUrl, requireApiVersion, type App } from 'obsidian';
import { isRecord } from '../../core/power-map/model';
import type { MapColor } from '../power-map/colors';

export function repository(input: string): string {
	let url: URL;
	try { url = new URL(input); } catch { throw new Error('Angiv projektets HTTPS-adresse i Forgejo.'); }
	if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
		!/^\/(?:[a-z0-9._-]+\/)+[a-z0-9._-]+\/?$/i.test(url.pathname)) {
		throw new Error('Brug projektets HTTPS-adresse uden login eller parametre, fx https://git.eksempel.dk/tfb/spil.');
	}
	const repo = url.href.replace(/\/$/, '').replace(/\.git$/, '');
	if (repo.endsWith('/')) throw new Error('Angiv projektets navn i Forgejo.');
	return repo;
}

function tokenKey(color: MapColor): string { return 'power-you-forgejo-' + color.id; }

export function issueToken(app: App, color: MapColor): string {
	if (requireApiVersion('1.11.4') && app.secretStorage) {
		const secret = app.secretStorage.getSecret(tokenKey(color));
		if (secret) {
			const stored: unknown = JSON.parse(secret);
			if (isRecord(stored) && stored.repo === color.repo && typeof stored.token === 'string') return stored.token;
		}
	}
	return '';
}

export function saveIssueToken(app: App, color: MapColor, token: string): void {
	if (requireApiVersion('1.11.4') && app.secretStorage) {
		app.secretStorage.setSecret(tokenKey(color), token ? JSON.stringify({ repo: color.repo, token }) : '');
	} else if (token) throw new Error('Private projekter kræver Obsidian 1.11.4 eller nyere.');
}

export interface Issue { title: string; link: string; number: number; }

export async function issues(repo: string, token: string, query: string, page: number) {
	const project = repository(repo);
	const parts = project.split('/');
	const slug = parts.splice(-2).join('/');
	const params = new URLSearchParams({ state: 'open', type: 'issues', limit: '25', page: String(page) });
	if (query) params.set('q', query);
	const response = await requestUrl({
		url: parts.join('/') + '/api/v1/repos/' + slug + '/issues?' + params.toString(),
		headers: token ? { Authorization: 'token ' + token } : {}, throw: false,
	});
	if (response.status !== 200) throw new Error('Kontrollér projektadressen og din læseadgang i Forgejo.');
	const entries: unknown = JSON.parse(response.text);
	if (!Array.isArray(entries)) throw new Error('Ugyldigt svar fra Forgejo.');
	const items: Issue[] = [];
	for (const item of entries as unknown[]) {
		if (!isRecord(item) || item.pull_request || item.state !== 'open' || typeof item.title !== 'string' ||
			typeof item.number !== 'number' || !Number.isSafeInteger(item.number) || item.number <= 0) continue;
		items.push({ title: item.title.slice(0, 200), number: item.number, link: project + '/issues/' + item.number });
	}
	const link = response.headers?.link ?? response.headers?.Link;
	return { items, more: link ? link.includes('rel="next"') : entries.length === 25 };
}

export class IssuePicker extends Modal {
	private owner = new Component();
	private rows?: Component;
	private version = 0;
	constructor(app: App, private color: MapColor, private select: (issue: Issue) => void) { super(app); }

	onOpen(): void {
		const repo = this.color.repo;
		if (!repo) return;
		this.setTitle('Åbne issues · ' + this.color.name);
		const root = this.contentEl;
		this.owner.load();
		root.addClass('pip-item-modal');
		const search = root.createEl('label', { text: 'Søg i ' + repo }).createEl('input', { type: 'search',
			attr: { placeholder: 'Søgeord', maxlength: 120, 'aria-label': 'Søg i Forgejo' } });
		const submit = root.createEl('button', { type: 'button', text: 'Søg' });
		const status = root.createDiv({ cls: 'pip-item-hint', attr: { role: 'status' } });
		const results = root.createDiv('pip-issues');
		const load = async (q: string, page: number) => {
			const version = ++this.version;
			if (this.rows) this.owner.removeChild(this.rows);
			const rows = this.rows = this.owner.addChild(new Component());
			results.empty();
			status.setText('Henter issues…');
			try {
				const { items, more } = await issues(repo, issueToken(this.app, this.color), q, page);
				if (version !== this.version) return;
				status.setText(items.length ? 'Vælg et issue for at tilføje et link.' : 'Ingen åbne issues fundet.');
				for (const issue of items) {
					const button = results.createEl('button', { type: 'button', text: '#' + issue.number + ' · ' + issue.title });
					rows.registerDomEvent(button, 'click', () => { this.select(issue); this.close(); });
				}
				for (const delta of [-1, 1]) {
					if (delta < 0 ? page === 1 : !more) continue;
					const button = results.createEl('button', { type: 'button', text: delta < 0 ? 'Forrige side' : 'Næste side' });
					rows.registerDomEvent(button, 'click', () => { void load(q, page + delta); });
				}
			} catch {
				if (version === this.version) status.setText('Kunne ikke hente issues. Kontrollér server, projekt og adgangstoken.');
			}
		};
		this.owner.registerDomEvent(submit, 'click', () => { void load(search.value.trim(), 1); });
		this.owner.registerDomEvent(search, 'keydown', e => {
			if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void load(search.value.trim(), 1); }
		});
		void load('', 1);
	}

	onClose(): void { this.version++; this.owner.unload(); this.contentEl.empty(); }
}
