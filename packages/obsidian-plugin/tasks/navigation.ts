import { setIcon, type Component } from 'obsidian';
import { today } from '../../core/data/dates';
import { applyColor, type MapColor } from '../power-map/colors';
import { dayLabel, isoWeek } from '../../core/power-map/model';
import type { MapDrag } from '../power-map/move';
import type { Agenda, Scope, TaskRow } from './agenda';
import { openTasksLabel } from '../../core/tasks/model';
import { weekday, weekdays } from '../../core/tasks/recurrence';

const shortDate = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function weekLabel({ date, dates }: Agenda): string {
	const first = new Date(dates[0] ?? date);
	const last = new Date(dates[dates.length - 1] ?? date);
	return `Uge ${isoWeek(date)} · ${shortDate.format(first)} – ${shortDate.format(last)}`;
}

function remaining(rows: TaskRow[]): number {
	return rows.filter(row => !row.done).length;
}

export function weekStrip(parent: HTMLElement, owner: Component, agenda: Agenda, drag: MapDrag, select: (date: string) => void): void {
	parent.empty();
	const now = today();
	for (const date of agenda.dates) {
		const rows = agenda.rows.week.filter(row => row.date === date);
		const count = remaining(rows);
		const label = rows.length && !count ? 'Alle opgaver udført' : openTasksLabel(count);
		const day = parent.createEl('button', { type: 'button', cls: 'pip-task-day', attr: {
			'data-task-date': date, 'data-day-focus': date, 'aria-pressed': String(date === agenda.date),
			'aria-label': `${dayLabel(date)}, ${label}`,
		} });
		if (date === now) day.setAttribute('aria-current', 'date');
		day.createSpan({ text: weekdays[weekday(date)]?.slice(0, 3), cls: 'pip-task-weekday' });
		day.createEl('strong', { text: String(Number(date.slice(8))) });
		const status = day.createSpan({ cls: 'pip-task-load' });
		if (!rows.length) status.setText('–');
		else if (!count) setIcon(status, 'check-check');
		else {
			status.createSpan({ text: String(count) });
			status.createSpan({ text: count === 1 ? ' åben' : ' åbne', cls: 'pip-task-load-label' });
		}
		owner.registerDomEvent(day, 'click', () => select(date));
		owner.registerDomEvent(day, 'keydown', event => {
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
			const index = agenda.dates.indexOf(date) + (event.key === 'ArrowLeft' ? -1 : 1);
			const next = agenda.dates[index];
			if (next) {
				event.preventDefault();
				parent.querySelector<HTMLButtonElement>(`[data-task-date="${next}"]`)?.focus();
			}
		});
		drag.bindTarget(day, date);
	}
}

const scopes = [
	['all', 'Alle opgaver', 'Alle', 'layers'], ['inbox', 'Uden dato', 'Uden dato', 'inbox'],
	['day', 'Valgt dag', 'Dag', 'sun'], ['week', 'Hele ugen', 'Uge', 'calendar-days'],
	['earlier', 'Tidligere', 'Før', 'history'], ['later', 'Kommende', 'Efter', 'calendar-clock'],
] as const;

export function scopeMenu(parent: HTMLElement, owner: Component, agenda: Agenda, current: Scope, select: (scope: Scope) => void): void {
	parent.empty();
	for (const [scope, label, short, icon] of scopes) {
		const count = remaining(agenda.rows[scope]);
		const button = parent.createEl('button', { type: 'button', attr: {
			'aria-pressed': String(scope === current), 'data-day-focus': scope, 'aria-label': `${label}, ${openTasksLabel(count)}`,
		} });
		setIcon(button.createSpan({ cls: 'pip-task-symbol' }), icon);
		button.createSpan({ text: label, cls: 'pip-task-long' });
		button.createSpan({ text: short, cls: 'pip-task-short' });
		button.createSpan({ cls: 'pip-task-total', text: String(count) });
		owner.registerDomEvent(button, 'click', () => select(scope));
	}
}

export function projectIds(colors: MapColor[], ids: Iterable<string>): Set<string> {
	const used = new Set(ids);
	return new Set([...colors.map(color => color.id).filter(id => used.has(id)), ...used]);
}

export function projectName(colors: MapColor[], id: string): string {
	return id === 'none' ? 'Uden projekt' : colors.find(color => color.id === id)?.name ?? id;
}

export function projectMenu(parent: HTMLElement, owner: Component, rows: TaskRow[], colors: MapColor[], current: string,
	select: (color: string) => void): void {
	const scroll = parent.querySelector<HTMLElement>('.pip-task-colors')?.scrollLeft ?? 0;
	parent.empty();
	const counts = new Map<string, number>();
	for (const { entry, done } of rows) {
		const color = entry.item.color ?? 'none';
		counts.set(color, (counts.get(color) ?? 0) + Number(!done));
	}
	parent.hidden = !current && (counts.size === 0 || (counts.size === 1 && counts.has('none')));
	if (parent.hidden) return;
	if (current && !counts.has(current)) counts.set(current, 0);
	parent.createEl('h3', { text: 'Projekter' });
	const group = parent.createDiv({ cls: 'pip-task-colors', attr: { role: 'group', 'aria-label': 'Filtrér efter projekt' } });
	for (const id of ['', ...projectIds(colors, counts.keys())]) {
		const count = counts.get(id) ?? remaining(rows);
		const color = colors.find(color => color.id === id);
		const name = id ? projectName(colors, id) : 'Alle projekter';
		const button = group.createEl('button', { type: 'button', attr: {
			'aria-pressed': String(current === id), 'data-day-focus': 'project-' + id, 'aria-label': name + ', ' + openTasksLabel(count),
		} });
		const mark = button.createSpan({ cls: 'pip-task-symbol' });
		if (!id) setIcon(mark, 'layers');
		else applyColor(mark.createSpan({ cls: 'pip-task-dot' }), color);
		button.createSpan({ text: name });
		button.createSpan({ cls: 'pip-task-total', text: String(count) });
		owner.registerDomEvent(button, 'click', () => select(id));
	}
	if (scroll) group.scrollLeft = scroll;
}
