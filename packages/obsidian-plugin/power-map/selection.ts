import { Notice, type Component } from 'obsidian';
import type PowerYouPlugin from '../main';
import { dateRange } from '../../core/power-map/model';
import type { CopiedDay } from './planning';

export class MapSelection {
	dates = new Set<string>();
	multiple = false;
	private anchor?: string;
	private updateToolbar?: () => void;
	private copies?: Promise<CopiedDay[]>;
	private copiedDates = new Set<string>();
	private saving = false;

	constructor(private root: HTMLElement, private plugin: PowerYouPlugin) {}

	clear(): void {
		this.dates.clear();
		this.anchor = undefined;
	}

	select(date: string, shift: boolean, toggle: boolean): void {
		if (shift && this.anchor) {
			this.range(this.anchor, date, this.dates, this.dates.has(date));
			return;
		}
		if (!toggle) this.clear();
		if (this.dates.has(date)) this.dates.delete(date);
		else if (this.dates.size < 366) this.dates.add(date);
		else { new Notice('Markér højst 366 dage ad gangen.'); return; }
		this.anchor = date;
		this.update();
	}

	range(first: string, last: string, base: Set<string>, remove: boolean): void {
		try {
			const next = new Set(base);
			for (const date of dateRange(first, last)) {
				if (remove) next.delete(date);
				else next.add(date);
			}
			if (next.size > 366) throw new Error('Markér højst 366 dage ad gangen.');
			this.dates = next;
			this.anchor = last;
			this.update();
		} catch (error) { new Notice(error instanceof Error ? error.message : 'Dagene kunne ikke markeres.'); }
	}

	get choosingTarget(): boolean { return this.copiedDates.size > 0; }

	private copy(focus?: string): void {
		const dates = this.dates.size ? [...this.dates] : focus ? [focus] : [];
		if (!dates.length) return;
		this.copiedDates = new Set(dates);
		this.clear();
		const copies = this.plugin.mapStore.copyDays(dates).catch((error: unknown) => {
			if (copies === this.copies) {
				this.cancel();
				new Notice(error instanceof Error ? error.message : 'Dagene kunne ikke kopieres.');
			}
			return [];
		});
		this.copies = copies;
		this.update();
	}

	private async paste(focus?: string): Promise<void> {
		const targets = this.dates.size ? [...this.dates] : focus ? [focus] : [];
		const copies = this.copies;
		if (this.saving || !copies || !targets.length) return;
		this.saving = true;
		this.updateToolbar?.();
		try {
			const days = await copies;
			if (this.copies !== copies || !days.length) return;
			await this.plugin.mapStore.pasteDays(days, targets);
			this.copiedDates.clear();
			this.clear();
			this.plugin.mapChanges.trigger('change');
			const count = Math.max(days.length, targets.length);
			new Notice(count === 1 ? '1 dag indsat.' : `${count} dage indsat.`);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Dagene kunne ikke indsættes.');
		} finally { this.saving = false; this.update(); }
	}

	cancel(): void {
		this.copies = undefined;
		this.copiedDates.clear();
		this.clear();
		this.update();
	}

	bind(owner: Component, toolbar: HTMLElement, edit: HTMLButtonElement, clear: HTMLButtonElement): void {
		const count = toolbar.createSpan({ cls: 'py-map-muted', attr: { role: 'status' } });
		const copy = toolbar.createEl('button', { type: 'button', text: 'Kopiér', attr: { title: 'Kopiér markerede dage (Ctrl+C)' } });
		const paste = toolbar.createEl('button', { type: 'button', text: 'Indsæt', attr: { title: 'Indsæt dage (Ctrl+V)' } });
		const cancel = toolbar.createEl('button', { type: 'button', text: 'Annuller' });
		this.updateToolbar = () => {
			const n = this.dates.size;
			const active = this.multiple || n > 0;
			const picking = this.choosingTarget;
			count.setText(picking && !n ? 'Vælg en startdag, og indsæt.' : n === 1 ? '1 dag markeret' : `${n} dage markeret`);
			count.hidden = !active && !picking;
			edit.hidden = clear.hidden = copy.hidden = !active || picking;
			edit.disabled = clear.disabled = copy.disabled = paste.disabled = !n || this.saving;
			paste.hidden = !this.copies || (!active && !picking);
			cancel.hidden = !picking;
		};
		owner.register(() => { this.updateToolbar = undefined; });
		owner.registerDomEvent(copy, 'click', () => this.copy());
		owner.registerDomEvent(paste, 'click', () => { void this.paste(); });
		owner.registerDomEvent(cancel, 'click', () => this.cancel());
		owner.registerDomEvent(this.root, 'keydown', event => {
			const target = event.target as HTMLElement;
			if (event.defaultPrevented || target.closest('input, textarea, select, [contenteditable="true"]')) return;
			const focus = target.closest('[data-map-date]')?.getAttribute('data-map-date') ?? undefined;
			if (event.key === 'Escape' && (this.copies || this.dates.size)) this.cancel();
			else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (this.dates.size || focus)) {
				const key = event.key.toLowerCase();
				if (key === 'c') { if (!event.repeat) this.copy(focus); }
				else if (key === 'v' && this.copies) { if (!event.repeat) void this.paste(focus); }
				else return;
			} else return;
			event.preventDefault();
			event.stopPropagation();
		});
		this.update();
	}

	update(): void {
		this.updateToolbar?.();
		const active = this.multiple || this.dates.size > 0;
		for (const button of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-map-date]'))) {
			const date = button.getAttribute('data-map-date') ?? '';
			const selected = this.dates.has(date);
			button.toggleClass('is-selected', selected);
			button.toggleClass('is-copied', this.choosingTarget && this.copiedDates.has(date));
			if (active || this.choosingTarget) button.setAttribute('aria-pressed', String(selected)); else button.removeAttribute('aria-pressed');
		}
	}
}
