import type PipPlugin from '../main';
import { DayPanel } from '../journal/day-panel';
import { Component, Modal, Notice, Setting, type App } from 'obsidian';
import { dayLabel, type HighlightPatch, type MapDay, type MapMonth } from '../../core/power-map/model';
import type { PowerMapStore } from './store';
import { DEFAULT_COLORS, type MapColor } from './colors';
import { colorPicker, HighlightEditor } from './highlight';

export class DayModal extends Modal {
	private owner = new Component();
	constructor(private plugin: PipPlugin, private date: string, private original: MapDay,
		private openJournal?: () => Promise<void>, private tasksVisible = false) { super(plugin.app); }

	onOpen(): void {
		this.owner.load();
		this.contentEl.addClass('pip-map-modal');
		this.setTitle(dayLabel(this.date));
		const editor = this.owner.addChild(new HighlightEditor(this.contentEl.createDiv(), this.plugin, this.date, this.original, () => this.close()));
		this.owner.addChild(new DayPanel(this.contentEl.createDiv(), this.plugin, this.date, { tasksVisible: this.tasksVisible }));
		const actions = this.contentEl.createDiv('pip-item-actions');
		if (this.openJournal) {
			const journal = actions.createEl('button', { type: 'button', text: 'Åbn PowerJournal' });
			this.owner.registerDomEvent(journal, 'click', () => {
				void editor.save(async () => {
					this.close();
					try { await this.openJournal?.(); }
					catch { new Notice('Journalen kunne ikke åbnes. Kalenderændringerne er gemt.'); }
				});
			});
		}
		const close = actions.createEl('button', { type: 'button', text: 'Luk' });
		this.owner.registerDomEvent(close, 'click', () => this.close());
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

export class HighlightModal extends Modal {
	private owner = new Component();
	private saving = false;
	private patch: HighlightPatch = {};

	constructor(app: App, private store: PowerMapStore, private dates: string[], private onSaved: () => void, private colors: MapColor[] = DEFAULT_COLORS) { super(app); }

	onOpen(): void {
		this.owner.load();
		this.contentEl.addClass('pip-map-modal');
		this.setTitle(`Redigér ${this.dates.length} markerede dage`);
		const sorted = [...this.dates].sort();
		this.contentEl.createEl('p', { text: `${dayLabel(sorted[0] ?? '')} – ${dayLabel(sorted[sorted.length - 1] ?? '')}`, cls: 'pip-map-muted' });
		this.contentEl.createEl('p', { text: 'Kun felter, du ændrer, gemmes. Dagenes øvrige aftaler bevares.', cls: 'pip-map-muted' });
		let titleInput: HTMLInputElement | undefined;
		new Setting(this.contentEl).setName('Dagens vigtigste').addText(text => {
			titleInput = text.inputEl;
			text.setPlaceholder('Fælles titel til dagene');
			text.inputEl.maxLength = 200;
			text.onChange(value => { this.patch.title = value.trim(); });
		});
		colorPicker(this.contentEl, this.owner, undefined, this.colors, color => { this.patch.color = color; });
		new Setting(this.contentEl).addButton(button => button.setButtonText('Ryd hovedtitler').onClick(() => {
			this.patch.title = '';
			if (titleInput) titleInput.value = '';
			new Notice('Hovedtitlerne fjernes, når ændringen gemmes.');
		}));
		new Setting(this.contentEl).setClass('pip-map-modal-actions')
			.addButton(button => button.setButtonText('Annuller').onClick(() => this.close()))
			.addButton(button => button.setButtonText('Gem på markerede dage').setCta().onClick(() => { void this.save(button.buttonEl); }));
	}

	private async save(button: HTMLButtonElement): Promise<void> {
		if (this.saving) return;
		if (!Object.keys(this.patch).length) { new Notice('Vælg en farve eller skriv en titel først.'); return; }
		this.saving = true;
		button.disabled = true;
		try {
			await this.store.saveHighlights(this.dates, this.patch);
			this.onSaved();
			this.close();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Dagene kunne ikke gemmes. Markeringen bevares; prøv igen.');
		} finally { this.saving = false; button.disabled = false; }
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

export function dayFromMonth(data: MapMonth, date: string): MapDay {
	return data.days[date] ?? { title: '', color: 'none', events: [] };
}
