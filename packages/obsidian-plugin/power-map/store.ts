import type { Row, TrackingYear } from '../../core/tracking/model';
import { mergeDay, moveScheduled, pastePlan, snapshot, type CopiedDay, type PlannedItem } from './planning';
import { occursOn, setSingleDate, type Task, type TaskList } from '../../core/tasks/model';
import { type App, type Editor, MarkdownView, normalizePath, TFile } from 'obsidian';
import { isDateKey, journalRelativePath, MONTHS, today } from '../../core/data/dates';
import { ensureParentFolders, validateJournalFolder } from '../data/paths';
import { changeTracking, readTracking, changeMonth, changeTasks, changeYear, readMonth, readTasks, readYear } from './markdown';
import { emptyDay, emptyMonth, emptyYear, fingerprint, type DayEvent, type HighlightPatch, type MapDay, type MapMonth, type MapYear, monthLabel, parseDay, parseYear } from '../../core/power-map/model';

function updateItem<T extends { id: string }>(items: T[], next: T | null, original: T | undefined, label: string): void {
	const index = items.findIndex(item => item.id === (original?.id ?? next?.id));
	if ((!next && !original) || JSON.stringify(items[index]) !== JSON.stringify(original)) {
		throw new Error(`${label} er ændret et andet sted. Åbn den igen, før du gemmer.`);
	}
	if (!next) items.splice(index, 1);
	else if (index < 0) items.push(next);
	else items[index] = next;
}

export class PowerMapStore {
	private pending: Promise<unknown> = Promise.resolve();
	private root: string;
	constructor(private app: App, rootFolder: string) { this.root = validateJournalFolder(rootFolder); }

	path(month: string): string {
		if (!isDateKey(`${month}-01`)) throw new Error('Vælg en gyldig måned.');
		const parts = journalRelativePath(`${month}-01`).split('/');
		return normalizePath(`${this.root}/${parts[0]}/${parts[1]}/Power Map.md`);
	}

	yearPath(year: string): string {
		if (!isDateKey(`${year}-01-01`)) throw new Error('Vælg et gyldigt år.');
		return normalizePath(`${this.root}/${year}/Power Map.md`);
	}

	async readYear(year: string): Promise<MapYear> {
		const file = this.app.vault.getAbstractFileByPath(this.yearPath(year));
		if (file && !(file instanceof TFile)) throw new Error('En mappe bruger årsoversigtens filnavn.');
		return file ? readYear(this.editorFor(file)?.getValue() ?? await this.app.vault.read(file)) : emptyYear();
	}

	async saveVision(year: string, colorId: string, text: string, original: string): Promise<void> {
		const path = this.yearPath(year);
		parseYear({ version: 1, visions: { [colorId]: text } });
		const change = (data: MapYear): void => {
			if ((data.visions[colorId] ?? '') !== original) throw new Error('Visionen er ændret et andet sted. Kopiér din kladde, og hent den gemte vision, før du gemmer.');
			data.visions[colorId] = text;
		};
		await this.updateNote(path, `# Power Map · ${year}\n`, content => changeYear(content, change));
	}

	private trackingPath(year: string): string {
		if (!isDateKey(year + '-01-01')) throw new Error('Vælg et gyldigt år.');
		return normalizePath(`${this.root}/${year}/Power Tracking.md`);
	}

	async readTracking(year: string): Promise<TrackingYear> {
		await this.pending;
		const file = this.app.vault.getAbstractFileByPath(this.trackingPath(year));
		if (file && !(file instanceof TFile)) throw new Error('En mappe bruger navnet Power Tracking.md.');
		return file ? readTracking(this.editorFor(file)?.getValue() ?? await this.app.vault.read(file), year) : { version: 1, days: {} };
	}

	async saveTracking(date: string, patch: Row, original: Row): Promise<void> {
		if (!isDateKey(date)) throw new Error('Vælg en gyldig dato.');
		const year = date.slice(0, 4);
		await this.updateNote(this.trackingPath(year), `# Power Tracking · ${year}\n`, content => changeTracking(content, year, data => {
			const row = data.days[date] ?? {};
			for (const [key, value] of Object.entries(patch)) {
				if (row[key] !== original[key] && row[key] !== value) throw new Error('Feltet er ændret et andet sted. Hent dagen igen.');
				if (value === undefined) delete row[key];
				else row[key] = value;
			}
			if (Object.keys(row).length) data.days[date] = row;
			else delete data.days[date];
		}));
	}

	private get taskPath(): string { return normalizePath(`${this.root}/Huskeliste.md`); }

	async readSchedule(): Promise<TaskList> {
		const file = this.app.vault.getAbstractFileByPath(this.taskPath);
		if (file && !(file instanceof TFile)) throw new Error('En mappe bruger huskelistens filnavn.');
		return file ? readTasks(this.editorFor(file)?.getValue() ?? await this.app.vault.read(file)) : { version: 1, tasks: [] };
	}

	async readTasks(): Promise<Task[]> {
		return (await this.readSchedule()).tasks;
	}

	async saveTask(next: Task | null, original?: Task): Promise<void> {
		await this.updateNote(this.taskPath, '# Huskeliste\n', content => changeTasks(content, data => {
			updateItem(data.tasks, next, original, 'Opgaven');
		}));
	}

	async setTaskDone(original: Task, date: string, done: boolean): Promise<void> {
		if (!original.start && date === '') return this.saveTask({ ...original, done }, original);
		await this.updateNote(this.taskPath, '# Huskeliste\n', content => changeTasks(content, data => {
			// Several dates in the same series can be checked before the view refreshes.
			const task = data.tasks.find(item => item.id === original.id);
			if (!task || !isDateKey(date) || !occursOn(task, date) ||
				JSON.stringify({ ...task, completed: original.completed }) !== JSON.stringify(original)) {
				throw new Error('Opgaven er ændret et andet sted. Prøv igen.');
			}
			if (task.completed.includes(date) === done) return;
			if (done) task.completed.push(date);
			else task.completed = task.completed.filter(day => day !== date);
		}));
	}

	private async updateNote(path: string, template: string, update: (content: string) => ReturnType<typeof changeYear>): Promise<void> {
		return this.enqueue(() => this.writeNote(path, template, update));
	}

	private async writeNote(path: string, template: string, update: (content: string) => ReturnType<typeof changeYear>): Promise<void> {
		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing && !(existing instanceof TFile)) throw new Error('En mappe bruger notens filnavn.');
		let file = existing;
		if (!file) {
			const initial = update(template);
			await ensureParentFolders(this.app, path);
			try { await this.app.vault.create(path, initial.content); return; }
			catch (error) {
				const raced = this.app.vault.getAbstractFileByPath(path);
				if (!(raced instanceof TFile)) throw error;
				file = raced;
			}
		}
		const editor = this.editorFor(file);
		if (editor) {
			const changed = update(editor.getValue());
			editor.replaceRange(changed.prefix, { line: 0, ch: 0 }, editor.offsetToPos(changed.prefixLength));
		} else await this.app.vault.process(file, content => update(content).content);
	}

	private legacyPaths(month: string): string[] {
		const parts = journalRelativePath(`${month}-01`).split('/');
		return [...new Set([`${this.root}/Power Map/${parts[0]}/${parts[1]}.md`, `PowerYou/Power Map/${parts[0]}/${parts[1]}.md`])];
	}

	// Only the plugin's exact storage paths should take over a Markdown tab.
	destination(path: string): { kind: 'month' | 'year' | 'tasks' | 'tracking'; date: string } | null {
		if (path === this.taskPath) return { kind: 'tasks', date: today() };
		if (!path.startsWith(this.root + '/')) return null;
		const parts = path.slice(this.root.length + 1).split('/');
		const year = parts[0];
		if (!year || !isDateKey(year + '-01-01')) return null;
		if (path === this.trackingPath(year)) return { kind: 'tracking', date: today().startsWith(year + '-') ? today() : year + '-01-01' };
		if (path === this.yearPath(year)) return { kind: 'year', date: year + '-01-01' };
		const month = MONTHS.indexOf(parts[1] ?? '') + 1;
		if (!month) return null;
		const key = year + '-' + String(month).padStart(2, '0');
		return path === this.path(key) ? { kind: 'month', date: key + '-01' } : null;
	}

	isMapPath(path: string): boolean {
		return path === this.taskPath || (path.startsWith(this.root + '/') && path.endsWith('/Power Map.md')) ||
			([`${this.root}/Power Map/`, 'PowerYou/Power Map/'].some(folder => path.startsWith(folder)) && path.endsWith('.md'));
	}

	private find(month: string): TFile | undefined {
		for (const path of [this.path(month), ...this.legacyPaths(month)]) {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (file instanceof TFile) return file;
			if (file) throw new Error('En mappe bruger kalendernotens filnavn.');
		}
		return undefined;
	}

	async read(month: string): Promise<MapMonth> {
		const file = this.find(month);
		return file ? readMonth(this.editorFor(file)?.getValue() ?? await this.app.vault.read(file), month) : emptyMonth();
	}

	async openMonth(month: string): Promise<MapMonth> {
		return this.enqueue(async () => { await this.moveLegacy(month); return this.read(month); });
	}

	private async moveLegacy(month: string): Promise<TFile | undefined> {
		const file = this.find(month);
		const path = this.path(month);
		if (!file || file.path === path) return file;
		// Validate before moving; Obsidian preserves the file identity and open editors.
		readMonth(this.editorFor(file)?.getValue() ?? await this.app.vault.read(file), month);
		await ensureParentFolders(this.app, path);
		const raced = this.app.vault.getAbstractFileByPath(path);
		if (raced instanceof TFile) return raced;
		if (raced) throw new Error('En mappe bruger kalendernotens filnavn.');
		await this.app.fileManager.renameFile(file, path);
		return file;
	}

	private async saveSeries(next: DayEvent | null, original?: DayEvent): Promise<void> {
		await this.updateNote(this.taskPath, '# Huskeliste\n', content => changeTasks(content, data => {
			updateItem(data.appointments ??= [], next, original, 'Aftalen');
		}));
	}

	async saveEvent(date: string, next: DayEvent | null, original?: DayEvent): Promise<void> {
		if (!isDateKey(date)) throw new Error('Vælg en gyldig dato.');
		if (original?.schedule) return this.saveSeries(next, original);
		if (next?.schedule) {
			await this.saveSeries(next);
			if (original) {
				try { await this.saveEvent(date, null, original); }
				catch (error) {
					await this.saveSeries(null, next);
					throw error;
				}
			}
			return;
		}
		await this.enqueue(() => this.write(date.slice(0, 7), data => {
			const day = data.days[date] ?? emptyDay();
			updateItem(day.events, next, original, 'Aftalen');
			data.days[date] = day;
		}));
	}

	async moveItem(entry: PlannedItem, from: string, to: string, time = entry.item.time, endTime?: string): Promise<void> {
		if (entry.kind === 'task' && !entry.item.start && from === '' && isDateKey(to)) {
			return this.saveTask(setSingleDate(entry.item, to, time), entry.item);
		}
		if (!isDateKey(from) || !isDateKey(to)) throw new Error('Vælg en gyldig dato.');
		if (from === to && time === entry.item.time) return;
		if (entry.kind === 'task' || entry.item.schedule) {
			return this.updateNote(this.taskPath, '# Huskeliste\n', content => changeTasks(content, list => {
				moveScheduled(list, entry, from, to, time, endTime);
			}));
		}
		const event = entry.item;
		const next = { ...event, time };
		if (endTime) next.endTime = endTime;
		if (from === to) return this.saveEvent(from, next, event);
		await this.enqueue(async () => {
			const days = await this.readDays([from, to]);
			const source = days[from] ?? emptyDay();
			const target = days[to] ?? emptyDay();
			const events = [...source.events];
			updateItem(events, null, event, 'Aftalen');
			const added = [...target.events];
			updateItem(added, next, undefined, 'Aftalen');
			await this.applyDays([
				{ date: to, before: target, after: { ...target, events: added } },
				{ date: from, before: source, after: { ...source, events } },
			]);
		});
	}

	private async readDays(dates: string[]): Promise<Record<string, MapDay>> {
		const days: Record<string, MapDay> = {};
		for (const month of new Set(dates.map(date => date.slice(0, 7)))) {
			Object.assign(days, (await this.read(month)).days);
		}
		return days;
	}

	async copyDays(dates: string[]): Promise<CopiedDay[]> {
		const [schedule, days] = await Promise.all([this.readSchedule(), this.readDays(dates)]);
		return [...dates].sort().map(date => snapshot(date, days[date] ?? emptyDay(), schedule));
	}

	async pasteDays(copies: CopiedDay[], targets: string[]): Promise<void> {
		const plan = pastePlan(copies, [...targets].sort());
		await this.enqueue(async () => {
			const tasks = plan.flatMap(day => day.tasks);
			if (tasks.length) await this.readSchedule();
			const dated = plan.filter(({ day }) => day.title || day.color !== 'none' || day.events.length);
			const days = await this.readDays(dated.map(item => item.date));
			const changes = dated.map(({ date, day }) => {
				const before = days[date] ?? emptyDay();
				return { date, before, after: mergeDay(before, day) };
			});
			await this.applyDays(changes, tasks);
		});
	}

	private async applyDays(changes: { date: string; before: MapDay; after: MapDay }[], tasks: Task[] = []): Promise<void> {
		const months = new Set(changes.map(change => change.date.slice(0, 7)));
		const write = (month: string, undo: boolean) => this.write(month, data => {
			for (const { date, before, after } of changes) {
				if (!date.startsWith(month)) continue;
				const current = data.days[date] ?? emptyDay();
				if (fingerprint(current) !== fingerprint(undo ? after : before)) throw new Error('Dagen er ændret. Prøv igen.');
				data.days[date] = { ...current, ...(undo ? before : after) };
			}
		});
		const written: string[] = [];
		try {
			for (const month of months) {
				await write(month, false);
				written.push(month);
			}
			if (tasks.length) await this.writeNote(this.taskPath, '# Huskeliste\n', content => changeTasks(content, list => {
				list.tasks.push(...tasks);
			}));
		} catch (error) {
			for (const month of written.reverse()) {
				try { await write(month, true); }
				catch { throw new Error('Nogle ændringer kunne ikke fortrydes. Kontrollér de berørte dage.'); }
			}
			throw error;
		}
	}

	async saveDay(date: string, draft: MapDay, original: MapDay): Promise<void> {
		if (!isDateKey(date)) throw new Error('Vælg en gyldig dato.');
		const valid = parseDay(draft);
		await this.enqueue(async () => this.write(date.slice(0, 7), data => {
			const current = data.days[date] ?? emptyDay();
			if (fingerprint(current) !== fingerprint(original)) throw new Error('Dagen er ændret et andet sted. Luk vinduet, og åbn dagen igen.');
			data.days[date] = { ...current, ...valid };
		}));
	}

	async saveHighlights(dates: string[], patch: HighlightPatch): Promise<void> {
		if (!dates.length || dates.length > 366 || dates.some(date => !isDateKey(date))) throw new Error('Markér mellem 1 og 366 gyldige dage.');
		parseDay({ ...emptyDay(), ...patch });
		const months = [...new Set(dates.map(date => date.slice(0, 7)))];
		await this.enqueue(async () => {
			for (const month of months) await this.read(month);
			for (const month of months) await this.write(month, data => {
				for (const date of dates.filter(date => date.startsWith(month))) {
					data.days[date] = parseDay({ ...(data.days[date] ?? emptyDay()), ...patch });
				}
			});
		});
	}

	private async write(month: string, change: (data: MapMonth) => void): Promise<void> {
		const path = this.path(month);
		let file = this.find(month);
		const template = `# Power Map · ${monthLabel(month + '-01')}\n`;
		const source = file ? this.editorFor(file)?.getValue() ?? await this.app.vault.read(file) : template;
		changeMonth(source, month, change);
		file = await this.moveLegacy(month);
		if (!file) {
			await ensureParentFolders(this.app, path);
			try { file = await this.app.vault.create(path, template); }
			catch (error) {
				const raced = this.app.vault.getAbstractFileByPath(path);
				if (!(raced instanceof TFile)) throw error;
				file = raced;
			}
		}
		const editor = this.editorFor(file);
		if (editor) {
			const changed = changeMonth(editor.getValue(), month, change);
			editor.replaceRange(changed.prefix, { line: 0, ch: 0 }, editor.offsetToPos(changed.prefixLength));
		} else await this.app.vault.process(file, content => changeMonth(content, month, change).content);
	}

	private editorFor(file: TFile): Editor | undefined {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			if (leaf.view instanceof MarkdownView && leaf.view.file?.path === file.path && leaf.view.getMode() === 'source') return leaf.view.editor;
		}
		return undefined;
	}

	private async enqueue<T>(action: () => Promise<T>): Promise<T> {
		const previous = this.pending;
		let release!: () => void;
		this.pending = new Promise<void>(resolve => { release = resolve; });
		try { await previous; return await action(); } finally { release(); }
	}
}
