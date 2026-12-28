import { Component, Notice } from 'obsidian';
import type PowerYouPlugin from '../main';
import { applyColor, type MapColor } from './colors';
import { emptyDay, type DayColor, type MapDay } from '../../core/power-map/model';

export function colorPicker(parent: HTMLElement, owner: Component, selected: DayColor | undefined, colors: MapColor[], change: (color: DayColor) => void): HTMLElement {
	const palette = parent.createDiv({ cls: 'py-map-palette', attr: { role: 'group', 'aria-label': 'Dagens farve' } });
	const buttons = new Map<DayColor, HTMLButtonElement>();
	const options = [{ id: 'none', name: 'Ingen farve' }, ...colors.filter(color => !color.hidden || color.id === selected)];
	for (const color of options) {
		const button = palette.createEl('button', { text: color.name, attr: { type: 'button', 'aria-pressed': String(color.id === selected) } });
		applyColor(button, colors.find(item => item.id === color.id));
		buttons.set(color.id, button);
		owner.registerDomEvent(button, 'click', () => {
			for (const [id, item] of buttons) item.setAttribute('aria-pressed', String(id === color.id));
			change(color.id);
		});
	}
	return palette;
}

export class HighlightEditor extends Component {
	private input!: HTMLInputElement;
	private swatch!: HTMLButtonElement;
	private submit!: HTMLButtonElement;
	private color: string;
	private saving = false;
	private palette?: Component;

	constructor(private parent: HTMLElement, private plugin: PowerYouPlugin, private date: string,
		private original: MapDay, private onSaved?: () => void) {
		super();
		this.original = { ...original };
		this.color = original.color;
	}

	onload(): void {
		this.parent.addClass('py-highlight-editor');
		const field = this.parent.createDiv('py-highlight-field');
		this.swatch = field.createEl('button', { type: 'button', cls: 'py-highlight-color' });
		this.input = field.createEl('input', { type: 'text', attr: {
			'aria-label': 'Dagens vigtigste', placeholder: 'Dagens vigtigste', maxlength: '200',
		} });
		this.submit = field.createEl('button', { type: 'button', text: 'Gem', cls: 'mod-cta', attr: { 'aria-label': 'Gem dagens vigtigste' } });
		this.registerDomEvent(this.input, 'input', () => this.updateField());
		this.registerDomEvent(this.input, 'keydown', event => {
			if (event.key === 'Enter' && !event.isComposing) {
				event.preventDefault();
				event.stopPropagation();
				if (this.dirty) void this.save();
			}
		});
		this.registerDomEvent(this.swatch, 'click', () => this.togglePalette(!this.palette));
		this.registerDomEvent(this.parent, 'keydown', event => {
			if (event.key !== 'Escape') return;
			if (!this.palette && !this.dirty) return;
			event.preventDefault();
			event.stopPropagation();
			if (this.palette) { this.togglePalette(false); this.swatch.focus(); }
			else this.reset();
		});
		this.registerDomEvent(this.submit, 'click', () => { void this.save(); });
		this.reset();
	}

	private get dirty(): boolean {
		return this.input.value.trim() !== this.original.title || this.color !== this.original.color;
	}

	update(day: MapDay): void {
		if (this.dirty || this.saving) return;
		if (day.title === this.original.title && day.color === this.original.color) { this.updateField(); return; }
		this.original = { ...day };
		this.reset();
	}

	private reset(): void {
		this.input.value = this.original.title;
		this.color = this.original.color;
		this.togglePalette(false);
		this.updateField();
	}

	private togglePalette(open: boolean): void {
		this.swatch.setAttribute('aria-expanded', String(open));
		if (this.palette) this.removeChild(this.palette);
		this.palette = undefined;
		if (!open) return;
		this.palette = this.addChild(new Component());
		const choices = colorPicker(this.parent, this.palette, this.color, this.plugin.settings.mapColors, next => {
			this.color = next;
			this.updateField();
			this.togglePalette(false);
			this.swatch.focus();
		});
		this.palette.register(() => choices.remove());
		choices.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
	}

	private updateField(): void {
		const selected = this.plugin.settings.mapColors.find(item => item.id === this.color);
		this.swatch.setAttribute('aria-label', 'Dagens farve – ' + (selected?.name ?? 'Ingen farve'));
		this.swatch.style.setProperty('--py-map-color', selected?.hex ?? '');
		this.submit.hidden = !this.dirty;
	}

	async save(done: (() => void | Promise<void>) | undefined = this.onSaved): Promise<void> {
		if (this.saving) return;
		this.saving = true;
		this.input.disabled = this.swatch.disabled = this.submit.disabled = true;
		this.togglePalette(false);
		try {
			if (this.dirty) {
				const store = this.plugin.mapStore;
				const current = (await store.read(this.date.slice(0, 7))).days[this.date] ?? emptyDay();
				if (current.title !== this.original.title || current.color !== this.original.color) {
					throw new Error('Dagens vigtigste er ændret et andet sted. Åbn dagen igen.');
				}
				const next = { ...current, title: this.input.value.trim(), color: this.color };
				await store.saveDay(this.date, next, current);
				this.original = next;
				this.reset();
				this.plugin.mapChanges.trigger('change');
			}
			await done?.();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Dagen kunne ikke gemmes. Prøv igen.');
		} finally {
			this.saving = false;
			this.input.disabled = this.swatch.disabled = this.submit.disabled = false;
		}
	}
}
