import { Component, Modal, Notice, Setting, type App } from 'obsidian';
import type PowerYouPlugin from '../main';
import { type MapColor, parseColors } from './colors';

export class ColorsModal extends Modal {
	private owner = new Component();
	private colors: MapColor[];
	private saving = false;
	private original: string;

	constructor(app: App, private plugin: PowerYouPlugin) {
		super(app);
		this.colors = parseColors(plugin.settings.mapColors);
		this.original = JSON.stringify(this.colors);
	}

	onOpen(): void {
		this.owner.load();
		this.contentEl.addClass('py-map-modal');
		this.setTitle('Farver og betydning');
		this.contentEl.createEl('p', { text: 'Navn og farve gælder også for tidligere dage. Skjul en farve for at fjerne den fra nye valg; tidligere markeringer bevares.', cls: 'py-map-muted' });
		const list = this.contentEl.createDiv('py-map-color-editor');
		for (const color of this.colors) this.colorRow(list, color);
		new Setting(this.contentEl).addButton(button => button.setButtonText('Tilføj farve').onClick(() => {
			if (this.colors.length >= 32) { new Notice('Du kan have højst 32 farver.'); return; }
			const id = 'color-' + Array.from(activeWindow.crypto.getRandomValues(new Uint32Array(3)), value => value.toString(16)).join('-');
			const color = { id, name: '', hex: '#6d9eeb', hidden: false };
			this.colors.push(color);
			this.colorRow(list, color, true);
		}));
		new Setting(this.contentEl).setClass('py-map-modal-actions')
			.addButton(button => button.setButtonText('Annuller').onClick(() => this.close()))
			.addButton(button => button.setButtonText('Gem farver').setCta().onClick(() => {
				if (this.saving) return;
				this.saving = true;
				button.setDisabled(true);
				this.plugin.run(async () => {
					try {
						if (JSON.stringify(this.plugin.settings.mapColors) !== this.original) throw new Error('Farverne er ændret et andet sted. Åbn farvevinduet igen.');
						const mapColors = parseColors(this.colors);
						await this.plugin.saveSettings({ ...this.plugin.settings, mapColors });
						this.close();
					} catch (error) { new Notice(error instanceof Error ? error.message : 'Farverne kunne ikke gemmes.'); }
					finally { this.saving = false; button.setDisabled(false); }
				});
			}));
	}

	private colorRow(parent: HTMLElement, color: MapColor, focus = false): void {
		const row = parent.createDiv('py-map-color-row');
		const input = row.createEl('input', { type: 'color', attr: { 'aria-label': 'Vælg farve' } });
		input.value = color.hex;
		this.owner.registerDomEvent(input, 'input', () => { color.hex = input.value; });
		const name = row.createEl('input', { type: 'text', attr: { placeholder: 'Betydning, fx ferie eller arbejde', 'aria-label': 'Farvens betydning', maxlength: '60' } });
		name.value = color.name;
		this.owner.registerDomEvent(name, 'input', () => { color.name = name.value; });
		const toggle = row.createEl('button', { text: color.hidden ? 'Vis' : 'Skjul', attr: { type: 'button', 'aria-pressed': String(!color.hidden) } });
		this.owner.registerDomEvent(toggle, 'click', () => {
			color.hidden = !color.hidden;
			toggle.setText(color.hidden ? 'Vis' : 'Skjul');
			toggle.setAttribute('aria-pressed', String(!color.hidden));
		});
		if (focus) name.focus();
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}
