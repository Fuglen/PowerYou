import { type App, MarkdownView, normalizePath, TFile, type WorkspaceLeaf } from 'obsidian';
import type { PowerYouSettings } from '../settings';
import { dateFromJournalPath, isDateKey, journalRelativePath, legacyRelativePaths } from '../../core/data/dates';
import { ensureParentFolders, validateJournalFolder } from './paths';
import { replaceReflections, type Reflections } from '../../core/data/reflections';
import { journalTemplate, migrateJournal, migrateLists } from './template';

// Live Preview shows the source whenever the caret is inside the fenced block.
export async function revealOverview(view: MarkdownView): Promise<void> {
	if (view.getMode() !== 'source') return;
	const { editor } = view;
	const block = /^```power-you-day[ \t]*\r?\n[\s\S]*?^```[ \t]*\r?$/m.exec(editor.getValue());
	if (!block) return;
	const end = editor.offsetToPos(block.index + block[0].length).line;
	const line = editor.getCursor().line;
	const inside = line >= editor.offsetToPos(block.index).line && line <= end;
	if (view.getState().source === true || (inside && end === editor.lastLine())) {
		const state = view.leaf.getViewState();
		await view.leaf.setViewState({ ...state, state: { ...state.state, mode: 'preview' } });
	} else if (inside && !editor.somethingSelected()) editor.setCursor(end + 1, 0);
}

export class JournalStore {
	private pending: Promise<unknown> = Promise.resolve();

	constructor(private app: App, private getSettings: () => PowerYouSettings) {}

	path(date: string): string {
		if (!isDateKey(date)) throw new Error('Vælg en gyldig journaldato.');
		const folder = validateJournalFolder(this.getSettings().rootFolder);
		return normalizePath(`${folder}/${journalRelativePath(date)}`);
	}

	dateForPath(path: string): string | null {
		const root = validateJournalFolder(this.getSettings().rootFolder);
		for (const folder of [root, `${root}/Journal`]) {
			if (path.startsWith(folder + '/')) {
				const date = dateFromJournalPath(path.slice(folder.length + 1));
				if (date) return date;
			}
		}
		return null;
	}

	async ensure(date: string): Promise<TFile> {
		const path = this.path(date);
		const folder = validateJournalFolder(this.getSettings().rootFolder);
		const oldPaths = [
			...legacyRelativePaths(date).map(relative => `${folder}/${relative}`),
			`${folder}/Journal/${journalRelativePath(date)}`,
			...legacyRelativePaths(date).map(relative => `${folder}/Journal/${relative}`),
		].map(path => normalizePath(path));
		const previous = this.pending;
		let release!: () => void;
		this.pending = new Promise<void>(resolve => { release = resolve; });
		try {
			await previous;
			return await this.ensureFile(path, oldPaths, date);
		} finally { release(); }
	}

	async open(date: string, leaf?: WorkspaceLeaf): Promise<void> {
		const file = await this.ensure(date);
		const target = leaf ?? this.app.workspace.getLeaf(false);
		await target.openFile(file);
		// Reopening the active file does not always emit another file-open event.
		if (target.view instanceof MarkdownView && target.view.file === file) await revealOverview(target.view);
	}

	private async ensureFile(path: string, oldPaths: string[], date: string): Promise<TFile> {
		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) return this.migrate(existing, date);
		if (existing) throw new Error('En mappe bruger journalens filnavn.');
		let legacy: TFile | undefined;
		for (const oldPath of oldPaths) {
			const old = this.app.vault.getAbstractFileByPath(oldPath);
			if (old instanceof TFile) { legacy = old; break; }
			if (old) throw new Error('En mappe bruger den tidligere journals filnavn.');
		}
		await ensureParentFolders(this.app, path);
		// Move the existing file through Obsidian, preserving text, open editors and links.
		if (legacy instanceof TFile) {
			await this.app.fileManager.renameFile(legacy, path);
			return this.migrate(legacy, date);
		}
		try { return await this.app.vault.create(path, journalTemplate(date)); }
		catch (error) {
			const raced = this.app.vault.getAbstractFileByPath(path);
			if (raced instanceof TFile) return this.migrate(raced, date);
			throw error;
		}
	}

	async saveReflections(path: string, date: string, original: Reflections, next: Reflections): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile) || this.dateForPath(path) !== date) throw new Error('Åbn dagens journal igen.');
		// A note opened directly in Obsidian may still contain the original lists.
		await this.edit(file, content => replaceReflections(migrateLists(content, date), date, original, next));
	}

	private migrate(file: TFile, date: string): Promise<TFile> {
		return this.edit(file, content => migrateJournal(content, date));
	}

	private async edit(file: TFile, transform: (content: string) => string): Promise<TFile> {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			if (!(leaf.view instanceof MarkdownView) || leaf.view.file?.path !== file.path || leaf.view.getMode() !== 'source') continue;
			const editor = leaf.view.editor;
			const content = editor.getValue();
			const migrated = transform(content);
			if (migrated !== content) {
				let start = 0, end = content.length, nextEnd = migrated.length;
				while (start < end && start < nextEnd && content[start] === migrated[start]) start++;
				while (end > start && nextEnd > start && content[end - 1] === migrated[nextEnd - 1]) { end--; nextEnd--; }
				editor.replaceRange(migrated.slice(start, nextEnd), editor.offsetToPos(start), editor.offsetToPos(end));
			}
			return file;
		}
		await this.app.vault.process(file, transform);
		return file;
	}
}
