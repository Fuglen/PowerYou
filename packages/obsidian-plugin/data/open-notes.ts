import { TRACKING_VIEW } from '../tracking/view';
import { getFrontMatterInfo, MarkdownView, TFile, type WorkspaceLeaf } from 'obsidian';
import type PipPlugin from '../main';
import { MAP_VIEW } from '../power-map/view';
import { TASK_VIEW } from '../tasks/view';
import { taskProperties } from '../../core/power-map/markdown';
import { revealOverview } from './store';

const properties = { tracking: ['power-tracking'], month: ['power-map'], year: ['power-map-year'], tasks: taskProperties };

export function registerNoteOpening(plugin: PipPlugin): void {
	const { workspace, metadataCache } = plugin.app;
	const raw = new WeakMap<WorkspaceLeaf, TFile>();
	let frame: number | undefined;
	let generation = 0;
	let closed = false;

	const open = async (file: TFile, view: MarkdownView, retry: () => void): Promise<void> => {
		if (view.file !== file || workspace.getActiveViewOfType(MarkdownView) !== view) return;
		const leaf = view.leaf;
		if (raw.get(leaf) === file) return;
		raw.delete(leaf);
		const path = file.path;
		const target = plugin.mapStore.destination(path);
		if (!target && !plugin.store.dateForPath(path)) return;
		// file-open can precede the Markdown load, even if the metadata is already cached.
		const text = view.getViewData();
		if (!text && file.stat.size > 0) return retry();
		if (!target) return revealOverview(view);
		const keys = properties[target.kind];
		const metadata = metadataCache.getFileCache(file)?.frontmatter;
		// Freshly created notes may not have reached the metadata cache yet.
		if (!keys.some(key => Object.prototype.hasOwnProperty.call(metadata ?? {}, key))) {
			const info = getFrontMatterInfo(text);
			if (!info.exists || !new RegExp('^(?:' + keys.join('|') + '):', 'm').test(info.frontmatter)) return;
		}
		const { kind, date } = target;
		await leaf.setViewState(kind === 'tracking' ? { type: TRACKING_VIEW, state: { date, mode: 'year', fromStorage: true } }
			: kind === 'tasks' ? { type: TASK_VIEW, state: { date, scope: 'all', fromStorage: true } }
			: { type: MAP_VIEW, state: { date, mode: kind, fromStorage: true } });
		// A busy leaf can resolve setViewState without changing its view.
		if (leaf.view === view && view.file === file) retry();
	};

	const forgetClosed = (): void => {
		const editing = plugin.reflectionSession.editing;
		if (!editing.size) return;
		const paths = new Set(workspace.getLeavesOfType('markdown').map(leaf => leaf.getViewState().state?.file));
		for (const path of editing.keys()) if (!paths.has(path)) editing.delete(path);
	};
	const schedule = (file: TFile | null): void => {
		if (closed) return;
		const current = ++generation;
		forgetClosed();
		if (frame !== undefined) window.cancelAnimationFrame(frame);
		if (!file) return;
		const deadline = Date.now() + 5000;
		const request = (previous?: MarkdownView): void => {
			if (closed || current !== generation || Date.now() >= deadline) return;
			frame = window.requestAnimationFrame(() => {
				const view = previous ?? workspace.getActiveViewOfType(MarkdownView);
				if (view) plugin.run(() => open(file, view, () => request(view)));
			});
		};
		request();
	};
	plugin.register(() => {
		closed = true;
		if (frame !== undefined) window.cancelAnimationFrame(frame);
	});
	plugin.registerEvent(workspace.on('file-open', schedule));
	workspace.onLayoutReady(() => schedule(workspace.getActiveFile()));
	plugin.registerEvent(workspace.on('layout-change', forgetClosed));
	plugin.registerEvent(workspace.on('file-menu', (menu, file) => {
		if (!(file instanceof TFile) || !plugin.mapStore.destination(file.path)) return;
		menu.addItem(item => item.setTitle('Åbn datafil som tekst').setIcon('file-code').onClick(() => plugin.run(async () => {
			const leaf = workspace.getLeaf('tab');
			raw.set(leaf, file);
			await leaf.openFile(file, { state: { mode: 'source', source: true } });
		})));
	}));
}
