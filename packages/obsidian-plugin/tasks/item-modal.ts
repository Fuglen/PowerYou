import { IssuePicker } from '../projects/forgejo';
import { Component, Modal, Notice } from 'obsidian';
import type PipPlugin from '../main';
import { isDateKey, today } from '../../core/data/dates';
import { newId } from '../power-map/planning';
import { dayLabel, isLegacyTask, type DayEvent } from '../../core/power-map/model';
import { locationLink, validateLocation } from '../power-map/location';
import { setSingleDate, type Task } from '../../core/tasks/model';
import { repeatFields } from './repeat-fields';
import { clockTime, timeFields } from './time-fields';

type Preset = Partial<Pick<DayEvent, 'title' | 'time' | 'endTime' | 'color' | 'location' | 'issue'>>;
export type Entry = ({ kind: 'task'; item?: Task } | { kind: 'event'; item?: DayEvent }) & { preset?: Preset; deferTime?: boolean };
export type OnSaved = (kind: Entry['kind'], date: string) => void;

function suggestedTime(date: string): string {
	if (date !== today()) return '09:00';
	const now = new Date();
	return clockTime(Math.min(1425, (Math.floor((now.getHours() * 60 + now.getMinutes()) / 15) + 1) * 15));
}

export class ItemModal extends Modal {
	private owner = new Component();
	private busy = false;
	private deleting = false;

	constructor(private plugin: PipPlugin, private date: string, private entry: Entry,
		private onSaved?: OnSaved) { super(plugin.app); }

	openForDeletion(): void {
		this.deleting = true;
		this.open();
	}

	onOpen(): void {
		this.owner.load();
		const root = this.contentEl;
		root.addClass('pip-item-modal');
		root.setAttribute('lang', 'da');
		const { item, preset } = this.entry;
		if (this.deleting && item) {
			this.setTitle(item.title);
			this.confirmDelete(() => this.close());
			return;
		}
		const task = this.entry.kind === 'task' ? this.entry.item : undefined;
		const event = this.entry.kind === 'event' ? this.entry.item : undefined;
		const rule = task ?? event?.schedule;
		const series = rule && rule.repeat !== 'once';
		let kind = this.entry.kind;
		this.setTitle(!item ? 'Opret' : series ? (task ? 'Redigér opgaveserie' : 'Redigér aftaleserie') : task ? 'Redigér opgave' : 'Redigér aftale');
		const title = root.createEl('input', { cls: 'pip-item-title', type: 'text',
			attr: { placeholder: 'Tilføj titel', 'aria-label': 'Titel', maxlength: '200' } });
		title.value = item?.title ?? preset?.title ?? '';
		const modes = root.createDiv({ cls: 'pip-switch', attr: { role: 'group', 'aria-label': 'Type' } });
		modes.hidden = !!item;
		const appointment = modes.createEl('button', { text: 'Aftale', type: 'button' });
		const todo = modes.createEl('button', { text: 'Opgave', type: 'button' });
		if (series) root.createEl('p', { cls: 'pip-item-hint', text: task ? 'Ændringer gælder hele serien. Hver dag har sin egen afkrydsning.' : 'Ændringer gælder hele serien.' });

		const noDate = root.createEl('label', { cls: 'pip-no-date' });
		const undated = noDate.createEl('input', { type: 'checkbox', attr: { 'aria-label': 'Uden dato' } });
		undated.checked = (task?.start ?? this.date) === '';
		noDate.createSpan({ text: 'Uden dato' });
		const when = root.createDiv('pip-item-fields');
		const dateLabel = when.createEl('label');
		const dateCaption = dateLabel.createSpan();
		const date = dateLabel.createEl('input', { type: 'date', attr: { 'aria-label': 'Dato', min: '0001-01-01', max: '9999-12-31' } });
		date.value = rule?.start || this.date || today();
		date.disabled = !!event && !event.schedule;
		const toggleTime = when.createEl('button', { type: 'button', cls: 'pip-toggle-time' });
		const optional = !!this.entry.deferTime || !!event?.untimed;
		let hasTime = !optional;
		toggleTime.hidden = !optional;
		const startLabel = when.createEl('label');
		const startCaption = startLabel.createSpan();
		const time = startLabel.createEl('select');
		const endLabel = when.createEl('label', { text: 'Til', cls: 'pip-end-time' });
		const end = endLabel.createEl('select', { attr: { 'aria-label': 'Aftalens sluttid' } });
		const colorLabel = root.createEl('label', { text: 'Farve' });
		const color = colorLabel.createEl('select', { attr: { 'aria-label': 'Aftalens farve' } });
		color.createEl('option', { text: 'Ingen farve', value: 'none' });
		const colors = this.plugin.settings.mapColors;
		const selected = item?.color ?? preset?.color ?? 'none';
		for (const c of colors.filter(c => !c.hidden || c.id === selected)) color.createEl('option', { text: c.name, value: c.id });
		if (selected !== 'none' && !colors.some(c => c.id === selected)) {
			color.createEl('option', { text: selected, value: selected });
		}
		color.value = selected;

		let issue = item?.issue ?? preset?.issue;
		const links = root.createDiv('pip-project-links');
		const pick = links.createEl('button', { type: 'button', text: 'Vælg issue' });
		const current = links.createSpan();
		const clear = links.createEl('button', { type: 'button', text: 'Fjern link' });
		const project = () => colors.find(c => c.id === color.value && c.repo);
		const showLink = () => {
			links.hidden = !project() && !issue;
			pick.hidden = !project();
			current.empty();
			locationLink(current, undefined, issue);
			clear.hidden = !issue;
		};
		this.owner.registerDomEvent(color, 'change', showLink);
		this.owner.registerDomEvent(clear, 'click', () => { issue = undefined; showLink(); });
		this.owner.registerDomEvent(pick, 'click', () => {
			const repo = project();
			if (repo) new IssuePicker(this.app, repo, selected => {
				issue = selected.link;
				if (!title.value.trim()) title.value = ('#' + selected.number + ' · ' + selected.title).slice(0, 200);
				showLink();
			}).open();
		});
		showLink();

		const repetition = root.createDiv('pip-item-repeat');
		const readRule = repeatFields(repetition, this.owner, date, dateCaption, rule);
		const times = { event: event && !event.untimed ? event.time : preset?.time || suggestedTime(this.date), task: task?.time ?? preset?.time ?? '' };
		const showTimes = timeFields(this.owner, time, end, Object.values(times), event?.endTime ?? preset?.endTime ?? '');
		const show = (next: Entry['kind']): void => {
			const isTask = next === 'task';
			kind = next;
			noDate.hidden = !isTask || !!series;
			when.hidden = repetition.hidden = isTask && undated.checked;
			appointment.setAttribute('aria-pressed', String(!isTask));
			todo.setAttribute('aria-pressed', String(isTask));
			color.setAttribute('aria-label', isTask ? 'Opgavens farve' : 'Aftalens farve');
			startLabel.hidden = !hasTime;
			endLabel.hidden = isTask || !hasTime;
			toggleTime.setText(hasTime ? 'Fjern tidspunkt' : 'Tilføj tidspunkt');
			toggleTime.setAttribute('aria-expanded', String(hasTime));
			time.value = times[kind];
			startCaption.setText(isTask ? 'Tid (valgfri)' : 'Fra');
			time.setAttribute('aria-label', isTask ? 'Opgavens tidspunkt' : 'Aftalens starttid');
			showTimes(isTask);
		};
		this.owner.registerDomEvent(undated, 'change', () => show(kind));
		this.owner.registerDomEvent(toggleTime, 'click', () => {
			hasTime = !hasTime;
			if (hasTime && !times[kind]) times[kind] = suggestedTime(date.value);
			show(kind);
			if (hasTime) time.focus();
		});
		this.owner.registerDomEvent(time, 'input', () => { times[kind] = time.value; });
		this.owner.registerDomEvent(appointment, 'click', () => show('event'));
		this.owner.registerDomEvent(todo, 'click', () => show('task'));
		show(kind);

		const location = root.createEl('label', { text: 'Lokation eller mødelink' }).createEl('input', {
			type: 'text', attr: { 'aria-label': 'Lokation eller mødelink', placeholder: 'Adresse, sted eller mødelink', maxlength: '2048' },
		});
		location.value = item?.location ?? preset?.location ?? '';
		const preview = root.createDiv('pip-item-preview');
		const updateLink = (): void => {
			preview.empty();
			try { locationLink(preview, location.value); }
			catch { preview.setText('Brug en adresse eller et HTTPS-link.'); }
		};
		this.owner.registerDomEvent(location, 'input', updateLink);
		updateLink();

		const actions = root.createDiv('pip-item-actions');
		if (item) this.deleteActions(actions);
		const cancel = actions.createEl('button', { text: 'Annuller', type: 'button' });
		this.owner.registerDomEvent(cancel, 'click', () => this.close());
		const save = actions.createEl('button', { text: 'Gem', type: 'button', cls: 'mod-cta' });
		const submit = (): void => {
			if (actions.hidden) return;
			const withoutDate = kind === 'task' && undated.checked;
			void this.commit(kind, withoutDate ? '' : date.value, async () => {
				if (!title.value.trim()) { title.focus(); throw new Error('Skriv en titel.'); }
				if (!withoutDate && !isDateKey(date.value)) throw new Error('Vælg en gyldig dato.');
				validateLocation(location.value.trim());
				const schedule = withoutDate ? { start: '', repeat: 'once' as const } : readRule();
				const fields = { id: item?.id ?? newId(), title: title.value.trim(), time: hasTime ? time.value : '', location: location.value.trim() };
				if (kind === 'task') {
					const base = task?.repeat === 'once' && task.start !== schedule.start
						? setSingleDate(task, schedule.start) : task;
					const next: Task = { completed: [], ...base, ...fields, ...schedule };
					if (withoutDate) { next.time = ''; next.done ??= false; }
					if (issue) next.issue = issue;
					else delete next.issue;
					if (color.value !== 'none') next.color = color.value;
					else delete next.color;
					for (const key of ['until', 'count', 'interval', 'weekdays', 'skipped'] as const) {
						if (schedule[key] === undefined) delete next[key];
					}
					await this.plugin.mapStore.saveTask(next, task);
				} else {
					if (hasTime && !time.value && (!event || !isLegacyTask(event))) throw new Error('Vælg en starttid, eller opret en opgave uden tidspunkt.');
					const next: DayEvent = { ...event, ...fields, endTime: hasTime ? end.value : '', color: color.value };
					if (issue) next.issue = issue;
					else delete next.issue;
					if (!hasTime) next.untimed = true;
					else delete next.untimed;
					if (schedule.repeat !== 'once' || event?.schedule) next.schedule = schedule;
					if (next.time) delete next.done;
					await this.plugin.mapStore.saveEvent(date.value, next, event);
				}
			});
		};
		this.owner.registerDomEvent(save, 'click', submit);
		this.owner.registerDomEvent(title, 'keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
		if (!item) title.focus();
	}

	private deleteActions(actions: HTMLElement): void {
		const remove = actions.createEl('button', { text: 'Slet', cls: 'pip-item-delete', type: 'button' });
		this.owner.registerDomEvent(remove, 'click', () => {
			actions.hidden = true;
			this.confirmDelete(() => { actions.hidden = false; remove.focus(); });
		});
	}

	private confirmDelete(cancel: () => void): void {
		const entry = this.entry;
		const confirm = this.contentEl.createDiv('pip-item-actions');
		const rule = entry.kind === 'task' ? entry.item : entry.item?.schedule;
		const series = rule && rule.repeat !== 'once';
		confirm.createEl('p', { text: series ? `Slet kun ${entry.kind === 'task' ? 'opgaven' : 'aftalen'} ${dayLabel(this.date)} eller hele serien?` : 'Slet denne post?' });
		const back = confirm.createEl('button', { text: 'Fortryd', type: 'button' });
		this.owner.registerDomEvent(back, 'click', () => { confirm.remove(); cancel(); });
		if (series) {
			const skip = confirm.createEl('button', { text: 'Kun denne dag', type: 'button' });
			this.owner.registerDomEvent(skip, 'click', () => { void this.commit(entry.kind, this.date, async () => {
				const skipped = [...rule.skipped ?? [], this.date];
				if (entry.kind === 'task' && entry.item) await this.plugin.mapStore.saveTask({ ...entry.item, skipped }, entry.item);
				if (entry.kind === 'event' && entry.item) await this.plugin.mapStore.saveEvent(this.date,
					{ ...entry.item, schedule: { ...rule, skipped } }, entry.item);
			}); });
		}
		const all = confirm.createEl('button', { text: series ? 'Slet hele serien' : 'Bekræft sletning', cls: 'mod-warning', type: 'button' });
		this.owner.registerDomEvent(all, 'click', () => { void this.commit(entry.kind, this.date, () => entry.kind === 'task'
			? this.plugin.mapStore.saveTask(null, entry.item) : this.plugin.mapStore.saveEvent(this.date, null, entry.item)); });
		back.focus();
	}

	private async commit(kind: Entry['kind'], date: string, action: () => Promise<void>): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await action();
			this.close();
			this.onSaved?.(kind, date);
			this.plugin.mapChanges.trigger('change');
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Kunne ikke gemme ændringen.');
		} finally { this.busy = false; }
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}
