import { type Component, Notice } from 'obsidian';
import type PowerYouPlugin from '../main';
import { applyColor, type MapColor } from './colors';
import type { MapYear } from '../../core/power-map/model';

interface VisionDraft { text: string; original: string; saving: boolean; }

export class YearProjects {
	color?: string;
	private drafts = new Map<string, VisionDraft>();
	constructor(private plugin: PowerYouPlugin) {}

	render(parent: HTMLElement, owner: Component, year: string, data: MapYear, used: Set<string>): void {
		const sidebar = parent.createEl('aside', { cls: 'py-map-year-sidebar', attr: { 'aria-label': `Årsplan ${year}` } });
		const visions = sidebar.createEl('section', { cls: 'py-map-visions', attr: { 'aria-label': `Årlig vision ${year}` } });
		visions.createEl('h3', { text: 'Årlig vision' });
		const list = visions.createDiv('py-map-visions-list');
		const colors = this.plugin.settings.mapColors.filter(color => !color.hidden || used.has(color.id) || data.visions[color.id] || this.drafts.get(this.draftKey(year, color.id))?.text);
		for (const color of colors) this.project(list, owner, year, color, data.visions[color.id] ?? '');
		const activity = sidebar.createEl('section', { cls: 'py-map-activity', attr: { 'aria-label': 'Aktivitet' } });
		activity.createEl('h3', { text: 'Aktivitet' });
		const actions = activity.createDiv('py-map-vision-tools');
		const clear = actions.createEl('button', { text: 'Fjern farve', attr: { type: 'button', 'aria-label': 'Fjern farve', 'data-map-color': 'none', 'data-map-focus': 'clear-color' } });
		owner.registerDomEvent(clear, 'click', () => this.choose(sidebar, 'none'));
		const projects = activity.createDiv('py-map-projects');
		for (const color of colors) {
			const project = projects.createEl('button', { cls: 'py-map-project', attr: {
				type: 'button', 'aria-label': `Farvelæg med ${color.name}`, 'data-map-color': color.id, 'data-map-focus': `color:${color.id}`,
			} });
			const swatch = project.createSpan({ cls: 'py-map-swatch', attr: { 'aria-hidden': 'true' } });
			applyColor(swatch, color);
			project.createSpan({ text: color.name });
			owner.registerDomEvent(project, 'click', () => this.choose(sidebar, color.id));
		}
		if (this.color !== 'none' && !colors.some(color => color.id === this.color)) this.color = undefined;
		this.choose(sidebar, this.color);
	}

	private choose(sidebar: HTMLElement, color: string | undefined): void {
		this.color = color;
		for (const button of Array.from(sidebar.querySelectorAll<HTMLButtonElement>('[data-map-color]'))) {
			button.setAttribute('aria-pressed', String(button.getAttribute('data-map-color') === color));
		}
	}

	private draftKey(year: string, color: string): string {
		return `${this.plugin.settings.rootFolder}:${year}:${color}`;
	}

	private project(parent: HTMLElement, owner: Component, year: string, color: MapColor, saved: string): void {
		const key = this.draftKey(year, color.id);
		const store = this.plugin.mapStore;
		let draft = this.drafts.get(key);
		if (!draft || (!draft.saving && draft.text === draft.original)) {
			draft = { text: saved, original: saved, saving: false };
			this.drafts.set(key, draft);
		}
		const current = draft;
		const row = parent.createDiv('py-map-vision');
		const header = row.createDiv('py-map-vision-header');
		const label = header.createDiv('py-map-vision-label');
		const swatch = label.createSpan({ cls: 'py-map-swatch', attr: { 'aria-hidden': 'true' } });
		applyColor(swatch, color);
		label.createSpan({ text: color.name });
		const actions = header.createDiv('py-map-vision-actions');
		const save = actions.createEl('button', { text: 'Gem', attr: {
			type: 'button', 'aria-label': `Gem årlig vision for ${color.name}`, 'data-map-focus': `save-vision:${color.id}`,
		} });
		const reload = actions.createEl('button', { text: '↶', attr: {
			type: 'button', 'aria-label': `Hent gemt vision for ${color.name}`, title: 'Hent gemt vision', 'data-map-focus': `reload-vision:${color.id}`,
		} });
		reload.hidden = current.text === current.original;
		reload.disabled = current.saving;
		owner.registerDomEvent(reload, 'click', () => {
			this.drafts.delete(key);
			this.plugin.mapChanges.trigger('change');
		});
		const input = row.createEl('textarea', { cls: 'py-map-vision-input', attr: {
			'aria-label': `Årlig vision for ${color.name} i ${year}`, placeholder: 'Årlig vision…', maxlength: '10000',
			'data-map-vision': color.id, 'data-map-focus': `vision:${color.id}`, rows: '2',
		} });
		input.value = current.text;
		input.disabled = current.saving;
		save.disabled = current.saving || current.text === current.original;
		owner.registerDomEvent(input, 'input', () => {
			current.text = input.value;
			save.disabled = current.text === current.original;
			reload.hidden = save.disabled;
		});
		owner.registerDomEvent(save, 'click', () => {
			reload.disabled = true;
			void this.save(store, year, color.id, current, input, save);
		});
	}

	private async save(store: PowerYouPlugin['mapStore'], year: string, color: string, draft: VisionDraft, input: HTMLTextAreaElement, button: HTMLButtonElement): Promise<void> {
		if (draft.saving) return;
		draft.saving = input.disabled = button.disabled = true;
		try {
			await store.saveVision(year, color, draft.text, draft.original);
			draft.original = draft.text;
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Visionen kunne ikke gemmes. Prøv igen.');
		} finally {
			draft.saving = input.disabled = false;
			button.disabled = draft.text === draft.original;
			this.plugin.mapChanges.trigger('change');
		}
	}
}
