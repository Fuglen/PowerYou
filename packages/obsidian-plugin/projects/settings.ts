import { Component, Menu, Modal, Notice, setIcon } from 'obsidian';
import type PowerYouPlugin from '../main';
import { applyColor, type MapColor } from '../power-map/colors';
import { ProjectEditor } from './editor';
import { WorkSetup } from './work-ui';

export class ProjectsModal extends Modal {
	private owner = new Component();
	private rows?: Component;
	private list!: HTMLElement;
	private expanded?: string;
	private saving = false;
	private closed = false;

	constructor(private plugin: PowerYouPlugin) { super(plugin.app); }

	onOpen(): void {
		this.owner.load();
		this.setTitle('Projekter i Power Map');
		const root = this.contentEl;
		root.addClass('py-project-manager');
		const tools = root.createDiv('py-project-tools');
		tools.createSpan({ text: 'Træk et projekt, eller brug pilene.' });
		const add = tools.createEl('button', { type: 'button', text: 'Tilføj projekt', cls: 'mod-cta' });
		this.owner.registerDomEvent(add, 'click', () => {
			if (this.saving) return;
			if (this.plugin.settings.mapColors.length >= 32) { new Notice('Du kan have højst 32 projekter.'); return; }
			new ProjectEditor(this.plugin, undefined, 'project', this.saved).open();
		});
		this.list = root.createDiv('py-project-list');
		let work = this.plugin.work?.color;
		this.owner.registerEvent(this.plugin.mapChanges.on('work', () => {
			if (work === this.plugin.work.color) return;
			work = this.plugin.work.color;
			this.render(this.expanded);
		}));
		this.render();
	}

	private saved = (id: string) => {
		this.expanded = id;
		this.render(id);
	};

	private render(focus?: string, direction?: number): void {
		if (this.closed) return;
		if (this.rows) this.owner.removeChild(this.rows);
		const owner = this.rows = this.owner.addChild(new Component());
		const colors = this.plugin.settings.mapColors;
		const scroll = this.list.scrollTop;
		this.list.empty();
		let dragged: number | undefined;
		let target: HTMLElement | undefined;
		let active: HTMLButtonElement | undefined;
		for (const [index, color] of colors.entries()) {
			const open = this.expanded === color.id;
			const row = this.list.createDiv('py-project-row');
			row.toggleClass('is-expanded', open);
			const heading = row.createDiv('py-project-head');
			const toggle = heading.createEl('button', { type: 'button', cls: 'py-project-toggle', attr: {
				'aria-expanded': String(open), 'aria-label': 'Projekt ' + color.name,
			} });
			toggle.draggable = true;
			setIcon(toggle.createSpan({ cls: 'py-project-icon' }), open ? 'chevron-down' : 'chevron-right');
			applyColor(toggle.createSpan({ cls: 'py-project-color' }), color);
			const name = toggle.createSpan('py-project-name');
			name.createSpan({ text: color.name });
			const work = this.plugin.work?.color === color.id;
			const labels = [color.hidden && 'Skjult', color.repo && 'Forgejo', color.twitch && 'Twitch',
				work && (this.plugin.work.online ? 'Outlook' : 'Arbejdsdage')].filter(Boolean);
			if (labels.length) name.createEl('small', { text: labels.join(' · ') });
			if (focus === color.id) active = toggle;
			owner.registerDomEvent(toggle, 'click', () => {
				if (this.saving) return;
				this.expanded = open ? undefined : color.id;
				this.render(color.id);
			});
			for (const delta of [-1, 1]) {
				const label = 'Flyt ' + color.name + (delta < 0 ? ' op' : ' ned');
				const arrow = heading.createEl('button', { type: 'button', cls: 'py-project-arrow', attr: { 'aria-label': label, title: label } });
				setIcon(arrow, delta < 0 ? 'arrow-up' : 'arrow-down');
				arrow.disabled = !colors[index + delta];
				if (focus === color.id && direction === delta && !arrow.disabled) active = arrow;
				owner.registerDomEvent(arrow, 'click', () => { void this.move(colors, index, index + delta); });
			}
			owner.registerDomEvent(toggle, 'dragstart', event => {
				dragged = index;
				if (event.dataTransfer) {
					event.dataTransfer.effectAllowed = 'move';
					event.dataTransfer.setData('application/x-power-you-project', 'move');
				}
			});
			owner.registerDomEvent(row, 'dragover', event => {
				if (dragged === undefined) return;
				event.preventDefault();
				target?.toggleClass('is-target', false);
				target = row;
				row.toggleClass('is-target', dragged !== index);
				row.toggleClass('is-after', dragged < index);
			});
			const finish = () => { dragged = undefined; target?.toggleClass('is-target', false); };
			owner.registerDomEvent(toggle, 'dragend', finish);
			owner.registerDomEvent(row, 'drop', event => {
				if (dragged === undefined) return;
				event.preventDefault();
				void this.move(colors, dragged, index);
				finish();
			});
			if (open) this.actions(row, owner, color, work);
		}
		this.list.scrollTop = scroll;
		active?.focus({ preventScroll: true });
		active?.scrollIntoView?.({ block: 'nearest' });
	}

	private actions(row: HTMLElement, owner: Component, color: MapColor, work: boolean): void {
		const actions = row.createDiv('py-project-actions');
		const edit = (mode: 'project' | 'forgejo' | 'twitch') => new ProjectEditor(this.plugin, color, mode, this.saved).open();
		const outlook = () => new WorkSetup(this.plugin, color.id).open();
		const button = (text: string, callback: () => void) => {
			const el = actions.createEl('button', { type: 'button', text });
			owner.registerDomEvent(el, 'click', callback);
		};
		button('Redigér projekt', () => edit('project'));
		if (color.repo) button('Forgejo', () => edit('forgejo'));
		if (color.twitch) button('Twitch', () => edit('twitch'));
		if (work) button(this.plugin.work.online ? 'Outlook' : 'Arbejdsdage', outlook);
		if (color.repo && color.twitch && this.plugin.work?.color) return;
		const add = actions.createEl('button', { type: 'button', text: 'Tilføj integration', cls: 'py-project-add', attr: { 'aria-haspopup': 'menu' } });
		owner.registerDomEvent(add, 'click', event => {
			const menu = new Menu();
			if (!color.repo) menu.addItem(item => item.setTitle('Forgejo').setIcon('git-branch').onClick(() => edit('forgejo')));
			if (!color.twitch) menu.addItem(item => item.setTitle('Twitch').setIcon('tv').onClick(() => edit('twitch')));
			if (!this.plugin.work?.color) menu.addItem(item => item.setTitle('Arbejdsdage i Outlook').setIcon('briefcase-business').onClick(outlook));
			if (event.detail === 0) {
				const rect = add.getBoundingClientRect();
				menu.showAtPosition({ x: rect.left, y: rect.bottom });
			} else menu.showAtMouseEvent(event);
		});
	}

	private async move(colors: MapColor[], from: number, to: number): Promise<void> {
		const project = colors[from];
		if (this.saving || !project || !colors[to] || from === to) return;
		if (colors !== this.plugin.settings.mapColors) {
			this.render();
			new Notice('Projekterne er ændret et andet sted. Prøv igen.');
			return;
		}
		const mapColors = [...colors];
		mapColors.splice(from, 1);
		mapColors.splice(to, 0, project);
		this.saving = true;
		try {
			await this.plugin.saveSettings({ ...this.plugin.settings, mapColors });
			this.render(project.id, Math.sign(to - from));
		} catch { new Notice('Kunne ikke gemme rækkefølgen.'); }
		finally { this.saving = false; }
	}

	onClose(): void { this.closed = true; this.owner.unload(); this.contentEl.empty(); }
}
