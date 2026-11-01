import { type App, type Editor, MarkdownView, normalizePath, TFile } from 'obsidian';
import { isDateKey, journalRelativePath } from '../data/dates';
import { ensureParentFolders, validateJournalFolder } from '../data/paths';
import { changeMonth, readMonth } from './markdown';
import { emptyDay, emptyMonth, fingerprint, type HighlightPatch, type MapDay, type MapMonth, monthLabel, parseDay } from './model';

export class PowerMapStore {
	private pending: Promise<unknown> = Promise.resolve();
	private root: string;
	constructor(private app: App, rootFolder: string) { this.root = validateJournalFolder(rootFolder); }

	path(month: string): string {
		if (!isDateKey(`${month}-01`)) throw new Error('Vælg en gyldig måned.');
		const parts = journalRelativePath(`${month}-01`).split('/');
		return normalizePath(`${this.root}/${parts[0]}/${parts[1]}/Power Map.md`);
	}

	private legacyPaths(month: string): string[] {
		const parts = journalRelativePath(`${month}-01`).split('/');
		return [...new Set([`${this.root}/Power Map/${parts[0]}/${parts[1]}.md`, `PowerYou/Power Map/${parts[0]}/${parts[1]}.md`])];
	}

	isMapPath(path: string): boolean {
		return (path.startsWith(this.root + '/') && path.endsWith('/Power Map.md')) ||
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
