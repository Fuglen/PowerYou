import { MarkdownRenderChild } from 'obsidian';
import type PowerYouPlugin from '../main';
import { isDateKey, today } from '../../core/data/dates';
import { readReflections } from '../../core/data/reflections';
import { dayLabel } from '../../core/power-map/model';
import { DayPanel } from './day-panel';

export class DayOverview extends MarkdownRenderChild {
	constructor(container: HTMLElement, private plugin: PowerYouPlugin, private date: string,
		private path?: string, private source = date) { super(container); }

	onload(): void {
		this.containerEl.empty();
		this.containerEl.addClass('py-day-overview');
		if (!isDateKey(this.date)) {
			this.containerEl.createEl('p', { text: 'Dagsoversigten kræver en dato som 2026-11-11.', attr: { role: 'alert' } });
			return;
		}
		const header = this.containerEl.createDiv('py-day-header');
		const map = header.createEl('h2').createEl('button', {
			text: 'Dagens overblik', attr: { type: 'button', 'aria-label': `Dagens overblik – åbn Power Map for ${dayLabel(this.date)}` },
		});
		this.registerDomEvent(map, 'click', () => this.plugin.run(() => this.plugin.openPowerMap(this.date)));
		if (this.date === today()) {
			this.addQuote();
			void this.plugin.tracking?.sync();
		}
		const path = this.path;
		const entries = readReflections(this.source, this.date);
		if (!entries) this.containerEl.createEl('p', { text: 'Tjek formatet i journalens kodeblok for at redigere refleksioner.', attr: { role: 'alert' } });
		const entry = path && this.plugin.store.dateForPath(path) === this.date && entries ? { path, entries } : undefined;
		this.addChild(new DayPanel(this.containerEl.createDiv(), this.plugin, this.date, { journal: { header, entry } }));
	}

	private addQuote(): void {
		const line = this.containerEl.createDiv('py-day-quote');
		let generation = 0;
		const update = async (): Promise<void> => {
			const current = ++generation;
			line.empty();
			if (!this.plugin.settings.dailyQuote || this.date !== today()) return;
			const quote = await this.plugin.quotes.get(this.plugin.app, this.date);
			if (!quote || current !== generation || this.date !== today()) return;
			line.createEl('em', { text: `“${quote.q}”` });
			line.createSpan({ text: ` — ${quote.a} · ` });
			line.createEl('a', { text: 'ZenQuotes', attr: { href: 'https://zenquotes.io/', target: '_blank', rel: 'noopener noreferrer' } });
		};
		this.registerEvent(this.plugin.mapChanges.on('quote-change', () => { void update(); }));
		this.register(() => { generation++; });
		void update();
	}
}
