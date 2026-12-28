import { Notice, setIcon, type Component } from 'obsidian';
import type PowerYouPlugin from '../main';
import { applyColor } from '../power-map/colors';
import { locationLink } from '../power-map/location';
import { MoveModal, type MapDrag } from '../power-map/move';
import type { PlannedItem } from '../power-map/planning';
import { itemMenu } from '../ui/item-menu';
import type { TaskRow } from './agenda';
import { ItemModal } from './item-modal';
import { repeatLabel, taskDone } from '../../core/tasks/model';
import { projectIds, projectName } from './navigation';

const planDate = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function itemTitle(parent: HTMLElement, owner: Component, plugin: PowerYouPlugin, date: string, entry: PlannedItem, row = parent): void {
	const { item, kind } = entry;
	const title = parent.createEl('button', { text: item.title, type: 'button', cls: 'py-day-item-title',
		attr: { 'aria-label': `Redigér ${item.title}`, 'data-day-focus': `edit-${date}-${kind}-${item.id}` } });
	owner.registerDomEvent(title, 'click', () => new ItemModal(plugin, date, entry).open());
	owner.registerDomEvent(row, 'contextmenu', event => itemMenu(event, plugin, date, entry));
}

export function taskCheckbox(row: HTMLElement, owner: Component, plugin: PowerYouPlugin, date: string, entry: PlannedItem): void {
	const check = row.createEl('label', { cls: 'py-task-check' }).createEl('input', { type: 'checkbox',
		attr: { 'aria-label': `Udført: ${entry.item.title}`, 'data-day-focus': `check-${date}-${entry.kind}-${entry.item.id}` } });
	check.checked = entry.kind === 'task' ? taskDone(entry.item, date) : !!entry.item.done;
	row.toggleClass('is-done', check.checked);
	owner.registerDomEvent(check, 'change', () => { void toggle(check, plugin, date, entry); });
}

async function toggle(check: HTMLInputElement, plugin: PowerYouPlugin, date: string, entry: PlannedItem): Promise<void> {
	if (check.getAttribute('aria-busy') === 'true') { check.checked = !check.checked; return; }
	check.setAttribute('aria-busy', 'true');
	try {
		if (entry.kind === 'task') await plugin.mapStore.setTaskDone(entry.item, date, check.checked);
		else await plugin.mapStore.saveEvent(date, { ...entry.item, done: check.checked }, entry.item);
	} catch (error) {
		check.checked = !check.checked;
		new Notice(error instanceof Error ? error.message : 'Ændringen kunne ikke gemmes.');
	} finally {
		check.removeAttribute('aria-busy');
		plugin.mapChanges.trigger('change');
	}
}

export function taskProgress(parent: HTMLElement, rows: TaskRow[]): void {
	const done = rows.filter(row => row.done).length;
	const summary = parent.createDiv({ cls: 'py-task-progress', attr: { role: 'status' } });
	summary.createSpan({ text: `${done} af ${rows.length} udført` });
	const progress = summary.createEl('progress', { attr: { 'aria-label': 'Udførte opgaver' } });
	progress.max = rows.length;
	progress.value = done;
}

export function projectRows(parent: HTMLElement, owner: Component, plugin: PowerYouPlugin, rows: TaskRow[], drag: MapDrag): void {
	const colors = plugin.settings.mapColors;
	const groups = new Map<string, TaskRow[]>();
	for (const row of rows) {
		const id = row.entry.item.color ?? 'none';
		const group = groups.get(id);
		if (group) group.push(row);
		else groups.set(id, [row]);
	}
	for (const id of projectIds(colors, groups.keys())) {
		const items = groups.get(id) ?? [];
		const heading = parent.createEl('h3', { cls: 'py-task-group' });
		const dot = heading.createSpan({ cls: 'py-task-dot' });
		applyColor(dot, colors.find(color => color.id === id));
		heading.createSpan({ text: projectName(colors, id) });
		heading.createSpan({ cls: 'py-task-total', text: String(items.length) });
		for (const row of items) renderTaskRow(parent, owner, plugin, row, drag, true);
	}
}

export function renderTaskRow(parent: HTMLElement, owner: Component, plugin: PowerYouPlugin, { entry, date }: TaskRow, drag?: MapDrag, groupByProject = false): void {
	const { item } = entry;
	const row = parent.createDiv('py-day-row py-task');
	const color = plugin.settings.mapColors.find(color => color.id === item.color);
	applyColor(row, color);
	taskCheckbox(row, owner, plugin, date, entry);
	const details = row.createDiv('py-task-details');
	itemTitle(details, owner, plugin, date, entry, row);
	const info = [item.time, entry.kind === 'task' ? repeatLabel(entry.item) : 'Aftale uden tidspunkt'].filter(Boolean);
	if (info.length) details.createSpan({ text: info.join(' · '), cls: 'py-day-muted' });
	if (groupByProject) {
		const label = date ? planDate.format(new Date(date)) : 'Uden dato';
		const plan = row.createEl('button', { type: 'button', cls: 'py-task-plan', attr: {
			'aria-label': `${date ? 'Flyt' : 'Planlæg'} ${item.title}, ${label}`, 'data-day-focus': 'plan-' + item.id,
		} });
		plan.toggleClass('is-undated', !date);
		setIcon(plan.createSpan(), date ? 'calendar-days' : 'calendar-plus');
		plan.createSpan({ text: date ? label : 'Vælg dato' });
		owner.registerDomEvent(plan, 'click', () => new MoveModal(plugin, entry, date).open());
	} else if (drag && item.color && item.color !== 'none') row.createSpan({ text: color?.name ?? item.color, cls: 'py-task-project' });
	locationLink(row, item.location, item.issue);
	if (drag) {
		drag.bindItem(row, date, entry);
		const more = row.createEl('button', { cls: 'py-task-icon', type: 'button', attr: {
			'aria-label': 'Handlinger for ' + item.title, 'aria-haspopup': 'menu', 'data-day-focus': `more-${date}-${entry.kind}-${item.id}`,
		} });
		setIcon(more, 'ellipsis');
		owner.registerDomEvent(more, 'click', event => itemMenu(event, plugin, date, entry));
	}
}
