import { MarkdownRenderChild, MarkdownView } from 'obsidian';
import type PowerYouPlugin from '../main';
import { addDays, isDateKey, today } from '../data/dates';
import { createDateDisclosure } from './disclosure';

export class JournalNavigation extends MarkdownRenderChild {
	constructor(containerEl: HTMLElement, private plugin: PowerYouPlugin, private sourcePath: string, private source: string) {
		super(containerEl);
	}

	onload(): void {
		const explicit = this.source.trim();
		if (explicit && !isDateKey(explicit)) {
			this.containerEl.createEl('p', { text: 'Skriv en dato som 2026-11-01, eller lad datoblokken være tom.', attr: { role: 'alert' } });
			return;
		}
		const date = explicit || this.plugin.store.dateForPath(this.sourcePath) || today();
		// Resolve the containing leaf so a popout or split keeps its own navigation.
		const leaf = this.plugin.app.workspace.getLeavesOfType('markdown').find(leaf =>
			leaf.view instanceof MarkdownView && leaf.view.containerEl.contains(this.containerEl));
		const nav = createDateDisclosure(this.containerEl, this, leaf?.view.containerEl);
		let busy = false;
		const open = (selected: string): void => {
			if (busy || !isDateKey(selected)) { input.value = date; return; }
			busy = true;
			nav.setAttribute('aria-busy', 'true');
			this.plugin.run(async () => {
				try { await this.plugin.store.open(selected, leaf); }
				finally { busy = false; input.value = date; nav.setAttribute('aria-busy', 'false'); }
			});
		};
		const previous = nav.createEl('button', { text: '←', attr: { type: 'button', 'aria-label': 'Forrige dag', title: 'Forrige dag' } });
		previous.disabled = !isDateKey(addDays(date, -1));
		this.registerDomEvent(previous, 'click', () => open(addDays(date, -1)));
		const input = nav.createEl('input', { type: 'date', attr: { lang: 'da', min: '0001-01-01', max: '9999-12-31', 'aria-label': 'Vælg dato' } });
		input.value = date;
		this.registerDomEvent(input, 'change', () => open(input.value));
		const next = nav.createEl('button', { text: '→', attr: { type: 'button', 'aria-label': 'Næste dag', title: 'Næste dag' } });
		next.disabled = !isDateKey(addDays(date, 1));
		this.registerDomEvent(next, 'click', () => open(addDays(date, 1)));
		const current = nav.createEl('button', { text: 'I dag', attr: { type: 'button' } });
		this.registerDomEvent(current, 'click', () => open(today()));
		const calendar = nav.createEl('button', { text: 'Power Map', attr: { type: 'button' } });
		this.registerDomEvent(calendar, 'click', () => this.plugin.run(() => this.plugin.openPowerMap(date)));
	}
}
