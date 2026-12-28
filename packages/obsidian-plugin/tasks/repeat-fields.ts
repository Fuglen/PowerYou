import type { Component } from 'obsidian';
import { isDateKey } from '../../core/data/dates';
import { repeatLabel, repeats, weekday, weekdays, type Repeat, type Schedule } from '../../core/tasks/recurrence';

export function repeatFields(root: HTMLElement, owner: Component, date: HTMLInputElement, caption: HTMLElement, original?: Schedule) {
	const select = (parent: HTMLElement, label: string, choices: Record<string, string>, value: string) => {
		const input = parent.createEl('label', { text: label }).createEl('select', { attr: { 'aria-label': label } });
		for (const [key, text] of Object.entries(choices)) input.createEl('option', { text, value: key });
		input.value = value;
		return input;
	};
	const number = (parent: HTMLElement, label: string, value: number) => {
		const input = parent.createEl('label', { text: label }).createEl('input', { type: 'number', attr: { min: '1', 'aria-label': label } });
		input.value = String(value);
		return input;
	};
	const workdays = [0, 1, 2, 3, 4];
	const preset = original?.weekdays?.join() === workdays.join() && !original.interval ? 'workdays'
		: original?.interval || original?.weekdays ? 'custom' : original?.repeat ?? 'once';
	const repeat = select(root, 'Gentagelse', { ...repeats, workdays: 'Alle hverdage (mandag til fredag)', custom: 'Tilpasset…' }, preset);
	const custom = root.createDiv('pip-item-fields');
	const interval = number(custom, 'Gentag hver', original?.interval ?? 1);
	const unit = select(custom, 'Enhed', { daily: 'Dag', weekly: 'Uge', monthly: 'Måned på dato', ordinal: 'Måned på ugedag', yearly: 'År' },
		original && original.repeat !== 'once' ? original.repeat : 'weekly');
	const group = root.createDiv({ cls: 'pip-repeat-days', attr: { role: 'group', 'aria-label': 'Gentag på' } });
	const chosen = new Set(original?.weekdays ?? [weekday(date.value)]);
	let edited = !!original?.weekdays;
	const buttons = weekdays.map((name, day) => {
		const button = group.createEl('button', { type: 'button', text: name.slice(0, 2), attr: { 'aria-label': name } });
		owner.registerDomEvent(button, 'click', () => {
			edited = true;
			if (chosen.has(day)) chosen.delete(day);
			else chosen.add(day);
			update();
		});
		return button;
	});
	const ending = root.createDiv('pip-item-fields');
	const ends = select(ending, 'Slutter', { never: 'Aldrig', until: 'Til og med', count: 'Efter' }, original?.until ? 'until' : original?.count ? 'count' : 'never');
	const untilLabel = ending.createEl('label', { text: 'Slutdato' });
	const until = untilLabel.createEl('input', { type: 'date', attr: { 'aria-label': 'Slutdato', max: '9999-12-31' } });
	until.value = original?.until ?? '';
	const count = number(ending, 'Forekomster', original?.count ?? 10);
	const hint = root.createEl('p', { cls: 'pip-item-hint', attr: { 'aria-live': 'polite' } });
	const read = (): Schedule => {
		const mode = repeat.value;
		const rule: Schedule = { start: date.value, repeat: (mode === 'custom' ? unit.value : mode === 'workdays' ? 'weekly' : mode) as Repeat };
		if (mode === 'once') return rule;
		if (mode === 'custom') {
			rule.interval = Number(interval.value);
			if (rule.repeat === 'weekly') rule.weekdays = [...chosen].sort((a, b) => a - b);
		}
		if (mode === 'workdays') rule.weekdays = workdays;
		if (ends.value === 'until') rule.until = until.value;
		if (ends.value === 'count') rule.count = Number(count.value);
		if (original?.skipped) rule.skipped = original.skipped;
		return rule;
	};
	function update(): void {
		const once = repeat.value === 'once';
		caption.setText(once ? 'Dato' : 'Startdato');
		date.setAttribute('aria-label', once ? 'Dato' : 'Startdato');
		custom.hidden = repeat.value !== 'custom';
		group.hidden = custom.hidden || unit.value !== 'weekly';
		ending.hidden = once;
		until.min = date.value;
		untilLabel.hidden = ends.value !== 'until';
		if (count.parentElement) count.parentElement.hidden = ends.value !== 'count';
		buttons.forEach((button, day) => button.setAttribute('aria-pressed', String(chosen.has(day))));
		hint.hidden = once || !isDateKey(date.value);
		if (!hint.hidden) hint.setText(!group.hidden && !chosen.size ? 'Vælg mindst én ugedag.' : repeatLabel(read()));
	}
	const refreshDate = (): void => {
		if (isDateKey(date.value)) {
			if (!edited) { chosen.clear(); chosen.add(weekday(date.value)); }
			for (const option of Array.from(repeat.options)) {
				if (['weekly', 'monthly', 'ordinal', 'yearly'].includes(option.value)) {
					option.setText(repeatLabel({ repeat: option.value as Repeat, start: date.value }));
				}
			}
		}
		update();
	};
	owner.registerDomEvent(date, 'change', refreshDate);
	for (const el of [repeat, unit, ends]) owner.registerDomEvent(el, 'change', update);
	owner.registerDomEvent(interval, 'input', update);
	refreshDate();
	return read;
}
