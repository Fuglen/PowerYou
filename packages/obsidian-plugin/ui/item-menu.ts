import { MoveModal } from '../power-map/move';
import type { PlannedItem } from '../power-map/planning';
import { isLegacyTask } from '../../core/power-map/model';
import { Menu } from 'obsidian';
import type PowerYouPlugin from '../main';
import { ItemModal, type OnSaved } from '../tasks/item-modal';

export function contextMenu(event: MouseEvent, fill: (menu: Menu) => void): void {
	const target = event.target as HTMLElement | null;
	if (event.defaultPrevented || target?.closest('a, input, textarea, select')) return;
	event.preventDefault();
	event.stopPropagation();
	const menu = new Menu();
	fill(menu);
	if (event.type === 'click' && event.detail === 0 && target) {
		const { left, bottom } = target.getBoundingClientRect();
		menu.showAtPosition({ x: left, y: bottom }, target.ownerDocument);
	} else menu.showAtMouseEvent(event);
}

export function addCreateItems(menu: Menu, plugin: PowerYouPlugin, date: string, options: { time?: string; saved?: OnSaved; deferTime?: boolean }): void {
	const { time, saved, deferTime } = options;
	const suffix = time ? ` kl. ${time}` : '';
	menu.addItem(item => item.setTitle('Opret aftale' + suffix).setIcon('calendar-plus')
		.onClick(() => new ItemModal(plugin, date, { kind: 'event', preset: { time }, deferTime }, saved).open()));
	menu.addItem(item => item.setTitle('Opret opgave' + suffix).setIcon('list-plus')
		.onClick(() => new ItemModal(plugin, date, { kind: 'task', preset: { time }, deferTime }, saved).open()));
}

export function itemMenu(event: MouseEvent, plugin: PowerYouPlugin, date: string, entry: PlannedItem): void {
	const source = entry.item;
	contextMenu(event, menu => {
		if (source.issue) {
			const link = source.issue;
			menu.addItem(item => item.setTitle('Åbn issue i Forgejo').setIcon('external-link')
				.onClick(() => { activeWindow.open(link, '_blank', 'noopener,noreferrer'); }));
		}
		const rule = entry.kind === 'task' ? entry.item : entry.item.schedule;
		const series = rule && rule.repeat !== 'once';
		menu.addItem(item => item.setTitle(series ? 'Redigér serien' : 'Redigér').setIcon('pencil')
			.onClick(() => new ItemModal(plugin, date, entry).open()));
		menu.addItem(item => item.setTitle(date ? 'Flyt til dato…' : 'Vælg dato…').setIcon('calendar-arrow-right')
			.onClick(() => new MoveModal(plugin, entry, date).open()));
		menu.addItem(item => item.setTitle(series ? (entry.kind === 'task' ? 'Kopiér som enkeltopgave' : 'Kopiér som enkeltaftale') : 'Lav en kopi').setIcon('copy')
			.onClick(() => new ItemModal(plugin, date, {
				kind: entry.kind === 'event' && isLegacyTask(source) ? 'task' : entry.kind,
				preset: source, deferTime: !!source.untimed,
			}).open()));
		menu.addSeparator();
		menu.addItem(item => item.setTitle('Slet…').setIcon('trash-2').setWarning(true)
			.onClick(() => new ItemModal(plugin, date, entry).openForDeletion()));
	});
}
