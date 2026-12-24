import type { Component } from 'obsidian';
import { timeMinutes } from '../journal/timeline-layout';

export function clockTime(minutes: number): string {
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const hours = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 2 });

function duration(minutes: number): string {
	return minutes < 60 ? `${minutes} min.` : `${hours.format(minutes / 60)} t.`;
}

export function timeFields(owner: Component, start: HTMLSelectElement, end: HTMLSelectElement, times: string[], initialEnd: string) {
	const slots = Array.from({ length: 96 }, (_, i) => clockTime(i * 15));
	const untimed = start.createEl('option', { text: 'Uden tid', value: '' });
	for (const value of [...new Set([...slots, ...times.filter(Boolean)])].sort()) start.createEl('option', { text: value, value });
	let selected = initialEnd;
	owner.registerDomEvent(end, 'input', () => { selected = end.value; });
	const refresh = (): void => {
		end.empty();
		end.createEl('option', { text: 'Uden sluttid', value: '' });
		end.disabled = !start.value;
		if (selected <= start.value || !start.value) selected = '';
		if (start.value) {
			for (const value of [...new Set([...slots, initialEnd])].sort()) {
				if (value <= start.value) continue;
				const length = duration(timeMinutes(value) - timeMinutes(start.value));
				end.createEl('option', { text: `${value} (${length})`, value });
			}
		}
		end.value = selected;
	};
	owner.registerDomEvent(start, 'change', () => { if (!end.parentElement?.hidden) refresh(); });
	return (isTask: boolean) => {
		untimed.hidden = !isTask && !!start.value;
		if (!isTask) refresh();
	};
}
