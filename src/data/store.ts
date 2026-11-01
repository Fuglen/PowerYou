import { type App, normalizePath, TFile, type WorkspaceLeaf } from 'obsidian';
import type { PowerYouSettings } from '../settings';
import { dateFromJournalPath, isDateKey, journalRelativePath, legacyRelativePaths } from './dates';
import { ensureParentFolders, validateJournalFolder } from './paths';
import { journalTemplate } from './template';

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
			return await this.ensureFile(path, oldPaths);
		} finally { release(); }
	}

	async open(date: string, leaf?: WorkspaceLeaf): Promise<void> {
		const file = await this.ensure(date);
		await (leaf ?? this.app.workspace.getLeaf(false)).openFile(file);
	}

	private async ensureFile(path: string, oldPaths: string[]): Promise<TFile> {
		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) return existing;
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
			return legacy;
		}
		try { return await this.app.vault.create(path, journalTemplate()); }
		catch (error) {
			const raced = this.app.vault.getAbstractFileByPath(path);
			if (raced instanceof TFile) return raced;
			throw error;
		}
	}
}
