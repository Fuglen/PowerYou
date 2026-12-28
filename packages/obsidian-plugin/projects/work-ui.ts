import { Component, Modal, Notice, requireApiVersion } from 'obsidian';
import type PowerYouPlugin from '../main';
import { today } from '../../core/data/dates';
import { yearMonths, monthDates, monthLabel } from '../../core/power-map/model';
import { beginLogin, GraphError, redeem, workLabels, type WorkStatus } from './graph';

export class WorkSetup extends Modal {
	private owner = new Component();

	constructor(private plugin: PowerYouPlugin, private color: string) { super(plugin.app); }

	onOpen(): void {
		this.owner.load();
		this.setTitle('Arbejdsdage i Outlook');
		const root = this.contentEl;
		root.addClass('py-item-modal');
		const work = this.plugin.work;
		if (!requireApiVersion('1.11.4')) {
			root.createEl('p', { text: 'Opdatér til Obsidian 1.11.4 eller nyere for at bruge arbejdsdage.' });
			return;
		}
		const name = this.plugin.settings.mapColors.find(c => c.id === this.color)?.name;
		root.createEl('p', { text: 'Arbejdsdage vises med farven ' + (name ?? this.color) + '. Kun dato, status og rettelser gemmes lokalt på enheden.' });
		root.createDiv({ cls: 'py-item-hint', text: 'Microsoft kræver Calendars.Read og offline_access. Brug et program godkendt af din arbejdsplads. PowerYou spørger kun efter arbejdstider og arbejdsplacering, når du åbner en måned eller journal. Ingen emner, mødetekster eller deltagere. Ingen noter sendes.' });
		const input = (label: string) => root.createEl('label', { text: label }).createEl('input', { type: 'text', attr: { 'aria-label': label } });
		const tenant = input('Lejer-id fra Microsoft Entra');
		const client = input('Program-id fra Microsoft Entra');
		const category = root.createEl('label', { cls: 'py-work-option', text: 'Læs også kategorier på heldagsaftaler for ferie, helligdage og sygdom' })
			.createEl('input', { type: 'checkbox' });
		category.checked = work.categories;
		const status = root.createDiv({ attr: { role: 'status' } });
		const actions = root.createDiv('py-item-actions');
		const login = actions.createEl('button', { type: 'button', text: 'Log ind med Microsoft', cls: 'mod-cta' });
		const manual = actions.createEl('button', { type: 'button', text: 'Brug uden login' });
		manual.hidden = work.online;
		this.owner.registerDomEvent(manual, 'click', () => {
			work.configure(this.color, false);
			this.close();
		});
		if (work.color) {
			root.createDiv({ cls: 'py-item-hint', text: 'Nyt login erstatter den tidligere arbejdsplan på enheden. Dine rettelser bevares. Afbryd for at fjerne både forbindelsen og alle lokale arbejdsdage.' });
			const disconnect = actions.createEl('button', { type: 'button', text: 'Afbryd og ryd arbejdsdage' });
			this.owner.registerDomEvent(disconnect, 'click', () => {
				if (!disconnect.getAttribute('data-confirm')) {
					disconnect.setAttribute('data-confirm', 'true');
					disconnect.setText('Bekræft sletning af arbejdsdage');
					return;
				}
				work.clear();
				this.close();
			});
		}
		let closed = false;
		let timer: number | undefined;
		this.owner.register(() => { closed = true; window.clearTimeout(timer); });
		const fail = (error: unknown) => {
			if (closed) return;
			login.disabled = false;
			status.setText(error instanceof GraphError ? error.message : 'Kunne ikke logge ind hos Microsoft.');
		};
		const start = async () => {
			const config = { tenant: tenant.value.trim(), client: client.value.trim() };
			login.disabled = true;
			status.setText('Henter enhedskode…');
			const grant = await beginLogin(config);
			if (closed) return;
			status.empty();
			status.createEl('a', { text: 'Log ind hos Microsoft', attr: {
				href: 'https://microsoft.com/devicelogin', target: '_blank', rel: 'noopener noreferrer',
			} });
			status.createEl('p', { text: 'Indtast koden ' + grant.code + ' og kontrollér programnavnet. Lad vinduet stå åbent.' });
			const poll = async (): Promise<void> => {
				if (closed) return;
				if (Date.now() >= grant.expires) throw new GraphError('Koden er udløbet. Prøv igen.');
				const token = await redeem(config, grant);
				if (closed) return;
				if (!token) { schedule(); return; }
				work.configure(this.color, category.checked, { ...config, refresh: token.refresh });
				this.close();
				new Notice('Outlook er forbundet. Se arbejdsdagene i Power Map.');
				void work.refresh(today().slice(0, 7));
			};
			const schedule = () => { timer = window.setTimeout(() => { void poll().catch(fail); }, grant.interval); };
			schedule();
		};
		this.owner.registerDomEvent(login, 'click', () => { void start().catch(fail); });
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

export function workField(root: HTMLElement, owner: Component, plugin: PowerYouPlugin, date: string): void {
	const work = plugin.work;
	if (!work?.color) return;
	const label = root.createEl('label', { cls: 'py-work-field', text: 'Arbejdsdag' });
	const picker = label.createEl('select', { attr: { 'aria-label': 'Arbejdsdag ' + date } });
	const imported = work.imported(date);
	picker.createEl('option', { value: '', text: imported ? 'Outlook · ' + workLabels[imported] : 'Ikke registreret' });
	for (const [value, text] of Object.entries(workLabels)) picker.createEl('option', { value, text });
	picker.value = work.explicit(date) ?? '';
	owner.registerDomEvent(picker, 'change', () => work.correct(date, picker.value as WorkStatus || undefined));
}

export class WorkReport extends Modal {
	private owner = new Component();
	private rows?: Component;
	constructor(private plugin: PowerYouPlugin, private date: string, private annual: boolean) { super(plugin.app); }

	onOpen(): void {
		this.owner.load();
		const year = this.date.slice(0, 4);
		const months = this.annual ? yearMonths(year) : [this.date.slice(0, 7)];
		this.setTitle('Arbejdsdage · ' + (this.annual ? year : monthLabel(this.date)));
		const root = this.contentEl;
		root.addClass('py-item-modal');
		const work = this.plugin.work;
		const overview = root.createDiv('py-work-counts');
		const info = root.createDiv({ cls: 'py-item-hint', attr: { role: 'status' } });
		const actions = root.createDiv('py-item-actions');
		const refresh = actions.createEl('button', { type: 'button', text: this.annual ? 'Hent hele året' : 'Opdatér fra Outlook' });
		const setup = actions.createEl('button', { type: 'button', text: 'Forbindelse' });
		this.owner.registerDomEvent(setup, 'click', () => {
			if (work.color) new WorkSetup(this.plugin, work.color).open();
		});
		this.owner.registerDomEvent(refresh, 'click', () => {
			refresh.disabled = true;
			void Promise.all(months.map(m => work.refresh(m, true))).finally(() => { refresh.disabled = false; });
		});
		const list = root.createDiv('py-work-list');
		if (!this.annual) void work.refresh(this.date.slice(0, 7));
		const render = () => {
			if (!work.color) { this.close(); return; }
			refresh.hidden = !work.online;
			overview.empty();
			list.empty();
			if (this.rows) this.owner.removeChild(this.rows);
			const rows = this.rows = this.owner.addChild(new Component());
			const totals = new Map<WorkStatus, number>();
			for (const month of months) {
				const counts = new Map<WorkStatus, number>();
				for (const date of monthDates(month + '-01')) {
					const value = work.status(date);
					if (value && value !== 'none') {
						totals.set(value, (totals.get(value) ?? 0) + 1);
						counts.set(value, (counts.get(value) ?? 0) + 1);
					}
					if (!this.annual) {
						const row = list.createDiv();
						row.createEl('time', { text: date, attr: { datetime: date } });
						workField(row, rows, this.plugin, date);
					}
				}
				if (this.annual) {
					const date = month + '-01';
					const row = list.createDiv();
					const open = row.createEl('button', { type: 'button', text: monthLabel(date) });
					rows.registerDomEvent(open, 'click', () => new WorkReport(this.plugin, date, false).open());
					const text = Array.from(counts, ([status, count]) => count + ' ' + workLabels[status].toLowerCase()).join(' · ');
					row.createSpan({ text: text || (work.online && !work.updated(month) ? 'Ikke hentet' : 'Ingen registreringer') });
				}
			}
			for (const [status, count] of totals) {
				const card = overview.createDiv();
				card.createEl('strong', { text: String(count) });
				card.createSpan({ text: workLabels[status] });
			}
			const synced = months.filter(m => work.updated(m)).length;
			const error = months.map(m => work.errors.get(m)).find(Boolean);
			info.setText((error ? error + ' ' : '') + (work.online ? 'Hentede måneder ' + synced + '/' + months.length + '. ' : '') +
				'Planlagte dage inklusive rettelser. Kontrollér de faktiske kørselsdage. En manuel rettelse har forrang.');
		};
		this.owner.registerEvent(this.plugin.mapChanges.on('work', render));
		render();
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}
