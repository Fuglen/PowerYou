import { Component, Modal, Notice } from 'obsidian';
import type PowerYouPlugin from '../main';
import type { PlannedItem } from './planning';
import { isDateKey } from '../../core/data/dates';

export async function moveItem(plugin: PowerYouPlugin, entry: PlannedItem, from: string, to: string, time?: string, end?: string): Promise<boolean> {
	try {
		await plugin.mapStore.moveItem(entry, from, to, time, end);
		plugin.mapChanges.trigger('change');
		return true;
	} catch (error) {
		new Notice(error instanceof Error ? error.message : 'Posten kunne ikke flyttes.');
		return false;
	}
}

export class MoveModal extends Modal {
	private owner = new Component();

	constructor(private plugin: PowerYouPlugin, private entry: PlannedItem, private from: string) { super(plugin.app); }

	onOpen(): void {
		this.owner.load();
		this.setTitle((this.from ? 'Flyt ' : 'Planlæg ') + this.entry.item.title);
		const root = this.contentEl;
		root.addClass('py-item-modal');
		const rule = this.entry.kind === 'task' ? this.entry.item : this.entry.item.schedule;
		if (rule && rule.repeat !== 'once') root.createEl('p', { text: 'Kun denne forekomst flyttes.' });
		const date = root.createEl('label', { text: 'Ny dato' }).createEl('input', { type: 'date',
			attr: { 'aria-label': 'Ny dato', min: '0001-01-01', max: '9999-12-31' } });
		date.value = this.from;
		const actions = root.createDiv('py-item-actions');
		const cancel = actions.createEl('button', { type: 'button', text: 'Annuller' });
		const save = actions.createEl('button', { type: 'button', text: this.from ? 'Flyt' : 'Planlæg', cls: 'mod-cta' });
		save.disabled = true;
		this.owner.registerDomEvent(cancel, 'click', () => this.close());
		this.owner.registerDomEvent(date, 'input', () => { save.disabled = date.value === this.from || !isDateKey(date.value); });
		const submit = async () => {
			if (save.disabled) return;
			date.disabled = save.disabled = true;
			if (await moveItem(this.plugin, this.entry, this.from, date.value)) this.close();
			else date.disabled = save.disabled = false;
		};
		this.owner.registerDomEvent(save, 'click', () => { void submit(); });
		this.owner.registerDomEvent(date, 'keydown', event => { if (event.key === 'Enter') void submit(); });
		date.focus();
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

export class MapDrag {
	private source?: { entry: PlannedItem; date: string; row: HTMLElement };
	private target?: HTMLElement;

	constructor(private owner: Component, private plugin: PowerYouPlugin, private selecting: boolean) {
		owner.register(() => this.reset());
	}

	bindItem(row: HTMLElement, date: string, entry: PlannedItem): void {
		if (this.selecting) return;
		row.draggable = true;
		this.owner.registerDomEvent(row, 'dragstart', event => {
			event.stopPropagation();
			this.source = { entry, date, row };
			row.addClass('is-dragging');
			if (event.dataTransfer) {
				event.dataTransfer.effectAllowed = 'move';
				event.dataTransfer.setData('application/x-power-you-item', 'move');
			}
		});
		this.owner.registerDomEvent(row, 'dragend', () => this.reset());
	}

	bindTarget(button: HTMLElement, date: string): void {
		this.owner.registerDomEvent(button, 'dragover', event => {
			if (!this.source || this.source.date === date) return;
			event.preventDefault();
			event.stopPropagation();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
			this.target?.toggleClass('is-drop-target', false);
			this.target = button;
			button.addClass('is-drop-target');
		});
		this.owner.registerDomEvent(button, 'dragleave', event => {
			if (!button.contains(event.relatedTarget as Node | null)) button.toggleClass('is-drop-target', false);
		});
		this.owner.registerDomEvent(button, 'drop', event => {
			const source = this.source;
			if (!source) return;
			event.preventDefault();
			event.stopPropagation();
			this.reset();
			if (date !== source.date) void moveItem(this.plugin, source.entry, source.date, date);
		});
	}

	private reset(): void {
		this.source?.row.toggleClass('is-dragging', false);
		this.target?.toggleClass('is-drop-target', false);
		this.source = this.target = undefined;
	}
}
