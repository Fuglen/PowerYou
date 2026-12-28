import { clockTime } from '../tasks/time-fields';
import { Component, Notice } from 'obsidian';
import type PipPlugin from '../main';
import { today } from '../../core/data/dates';
import { formatValue, validValue, valueOf, type Column, type Row, type Value } from '../../core/tracking/model';
import { sleepEnabled } from './sleep';

const diet = ['1 · Som planlagt', '2 · Små afvigelser', '3 · Uden for planen'];

export class DailyFields extends Component {
	private refresh = new Map<string, () => void>();
	private status!: HTMLElement;
	private source!: HTMLElement;
	private pending = 0;
	private store = this.plugin.mapStore;
	private failed = false;

	constructor(private root: HTMLElement, private plugin: PipPlugin, private date: string, private row: Row) { super(); }

	onload(): void {
		const tools = this.root.createDiv('pip-track-tools pip-track-save');
		this.status = tools.createSpan({ cls: 'pip-track-muted', attr: { role: 'status' } });
		const auto = this.date === today() && sleepEnabled(this.plugin.app);
		if (auto) {
			const sync = tools.createEl('button', { type: 'button', text: 'Hent søvn' });
			const load = async (force: boolean) => {
				sync.disabled = true;
				const message = await this.plugin.tracking.sync(force);
				if (!this.pending && !this.failed) this.status.setText(message);
				sync.disabled = false;
			};
			this.registerDomEvent(sync, 'click', () => { void load(true); });
			void load(false);
		}
		this.source = this.root.createDiv('pip-track-muted');
		const grid = this.root.createDiv('pip-track-fields');
		for (const column of this.plugin.settings.columns.filter(c => !c.hidden)) {
			const field = grid.createDiv('pip-track-field pip-track-' + column.kind);
			field.createSpan({ text: column.label, cls: 'pip-track-label' });
			this.refresh.set(column.id, this.control(field, column));
		}
		this.update();
		this.registerEvent(this.plugin.mapChanges.on('tracking-change', (date, changes, sender) => {
			if (date !== this.date || sender === this) return;
			const patch = changes as Row;
			Object.assign(this.row, patch);
			for (const id of Object.keys(patch)) this.refresh.get(id)?.();
			this.updateSleep();
		}));
	}

	private update(): void {
		for (const refresh of this.refresh.values()) refresh();
		this.updateSleep();
	}

	private updateSleep(): void {
		this.refresh.get('sleep')?.();
		this.source.hidden = !this.refresh.has('asleep') && !this.refresh.has('up') && !this.refresh.has('sleep');
		this.source.setText(this.row.sleepSource === 'stages' ? 'Søvnfaser · anslået søvnstart og tidspunkt ude af sengen.'
			: this.row.sleepSource === 'onset' ? 'Søvnfaser · anslået søvnstart. Kontrollér sluttiden.'
			: this.row.sleepSource === 'imported-start' ? 'Anslået søvnstart fra Home Assistant. Dit tidspunkt for at stå op er bevaret.'
			: this.row.sleepSource === 'imported-end' ? 'Anslået sluttid fra Home Assistant. Din søvnstart er bevaret.'
			: this.row.sleepSource === 'session' ? 'Fra registreringens start og slut. Ret tiderne, hvis de afviger.'
			: 'Angiv natten, der sluttede denne dag.');
	}

	private save(id: string, value: Value | undefined): void {
		if (this.row[id] === value) return;
		const original = { ...this.row };
		const patch: Row = { [id]: value };
		if (id === 'asleep' || id === 'up') {
			patch.elapsed = undefined;
			patch.sleepSource = 'manual';
		}
		Object.assign(this.row, patch);
		this.refresh.get(id)?.();
		this.updateSleep();
		this.status.setText('Gemmer…');
		this.pending++;
		void this.persist(patch, original);
	}

	private async persist(patch: Row, original: Row): Promise<void> {
		try {
			await this.store.saveTracking(this.date, patch, original);
			if (this.store === this.plugin.mapStore) this.plugin.mapChanges.trigger('tracking-change', this.date, patch, this);
		} catch (error) {
			this.failed = true;
			new Notice(error instanceof Error ? error.message : 'Kunne ikke gemme tracking.');
		} finally {
			this.pending--;
			if (!this.pending) this.status.setText(this.failed ? 'Ikke alt er gemt. Kontrollér dagen igen.' : 'Gemt');
		}
	}

	private control(field: HTMLElement, column: Column): () => void {
		const { id, kind, label } = column;
		const show = () => formatValue(kind, valueOf(this.row, column));
		if (kind === 'sleep') {
			const output = field.createEl('output', { attr: { 'aria-label': label } });
			return () => output.setText(show());
		}
		if (kind === 'yes' || kind === 'diet') {
			const group = field.createDiv({ cls: 'pip-track-options', attr: { role: 'group', 'aria-label': label } });
			const options = kind === 'yes' ? [true, false] : [1, 2, 3];
			const buttons = options.map((value, i) => {
				const text = kind === 'yes' ? formatValue(kind, value) : diet[i] ?? '';
				const button = group.createEl('button', { type: 'button', text, attr: { 'aria-label': label + ' · ' + text } });
				this.registerDomEvent(button, 'click', () => this.save(id, this.row[id] === value ? undefined : value));
				return button;
			});
			return () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(this.row[id] === options[i])));
		}
		if (kind === 'text') {
			const notes = field.createEl('textarea', { attr: { 'aria-label': label, maxlength: 4000, rows: 2 } });
			let timer: number | undefined;
			const flush = () => {
				if (timer === undefined) return;
				window.clearTimeout(timer);
				timer = undefined;
				this.save(id, notes.value || undefined);
			};
			this.registerDomEvent(notes, 'input', () => {
				window.clearTimeout(timer);
				timer = window.setTimeout(flush, 500);
			});
			this.registerDomEvent(notes, 'change', flush);
			this.register(flush);
			return () => { if (timer === undefined && notes.value !== (this.row[id] ?? '')) notes.value = String(this.row[id] ?? ''); };
		}
		const controls = field.createDiv('pip-track-controls');
		const slider = kind === 'percent' ? controls.createEl('input', { type: 'range', attr: { min: 0, max: 100, 'aria-label': label + ' i procent' } }) : undefined;
		const input = controls.createEl('input', { type: kind === 'time' ? 'time' : kind === 'timer' ? 'text' : 'number',
			attr: { 'aria-label': label, placeholder: kind === 'timer' ? 'mm:ss' : '–' } });
		if (slider) {
			input.min = '0';
			input.max = '100';
			input.inputMode = 'numeric';
			controls.createSpan({ text: '%' });
			this.registerDomEvent(slider, 'input', () => { input.value = slider.value; });
			this.registerDomEvent(slider, 'change', () => this.save(id, Number(slider.value)));
		}
		if (id === 'up' && this.date === today()) {
			const now = controls.createEl('button', { type: 'button', text: 'Nu', attr: { 'aria-label': 'Stod op nu' } });
			this.registerDomEvent(now, 'click', () => {
				const time = new Date();
				this.save(id, clockTime(time.getHours() * 60 + time.getMinutes()));
			});
		}
		if (kind === 'timer') {
			input.inputMode = 'decimal';
			field.createSpan({ cls: 'pip-track-muted', text: 'Minutter eller mm:ss' });
		}
		this.registerDomEvent(input, 'change', () => {
			const raw = input.value.trim();
			if (raw === '' && !input.validity?.badInput) { this.save(id, undefined); return; }
			let value: Value = kind === 'time' ? raw : Number(raw);
			if (kind === 'timer') {
				const match = /^(\d{1,4})(?:[:.,]([0-5]\d))?$/.exec(raw);
				value = match ? Number(match[1]) * 60 + Number(match[2] ?? 0) : NaN;
			}
			if (input.validity?.badInput || !validValue(kind, value)) {
				new Notice(kind === 'timer' ? 'Angiv minutter eller mm:ss, fx 10:30.' : 'Kontrollér værdien for ' + label + '.');
				this.refresh.get(id)?.();
				return;
			}
			this.save(id, value);
		});
		return () => {
			const value = this.row[id];
			input.value = value === undefined ? '' : kind === 'timer' ? show() : String(value);
			if (slider) {
				slider.value = String(value ?? 50);
				slider.toggleClass('is-unset', value === undefined);
			}
		};
	}
}
