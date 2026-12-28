import { normalizePath, TFolder, type App } from 'obsidian';

export function validateJournalFolder(value: string): string {
	const path = value.trim().replace(/\\/g, '/');
	if (!path || path.startsWith('/') || /[:*?"<>|]/.test(path) || Array.from(path).some(character => character.charCodeAt(0) < 32) ||
		path.split('/').some(part => part.startsWith('.'))) {
		throw new Error('Vælg en mappe i din boks uden skjulte mapper, overordnede stier eller ugyldige tegn.');
	}
	return normalizePath(path);
}

export async function ensureParentFolders(app: App, path: string): Promise<void> {
	let folderPath = '';
	for (const part of path.split('/').slice(0, -1)) {
		folderPath = normalizePath(folderPath ? `${folderPath}/${part}` : part);
		const folder = app.vault.getAbstractFileByPath(folderPath);
		if (folder instanceof TFolder) continue;
		if (folder) throw new Error(`En fil bruger mappens navn: ${folderPath}.`);
		try { await app.vault.createFolder(folderPath); }
		catch (error) { if (!(app.vault.getAbstractFileByPath(folderPath) instanceof TFolder)) throw error; }
	}
}
