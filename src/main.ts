import { Plugin, Notice, Events, type TAbstractFile } from 'obsidian';
import { loadSettings, type PowerYouSettings, PowerYouSettingTab } from './settings';
import { JournalStore } from './data/store';
import { today } from './data/dates';
import { JournalNavigation } from './ui/navigation';
import { PowerMapStore } from './power-map/store';
import { MAP_VIEW, PowerMapView } from './power-map/view';

export default class PowerYouPlugin extends Plugin {
	settings!: PowerYouSettings;
	store!: JournalStore;
	mapStore!: PowerMapStore;
	mapChanges = new Events();

	async onload(): Promise<void> {
		this.settings = loadSettings(await this.loadData());
		this.store = new JournalStore(this.app, () => this.settings);
		this.mapStore = new PowerMapStore(this.app, this.settings.rootFolder);
		this.registerView(MAP_VIEW, leaf => new PowerMapView(leaf, this));
		this.addRibbonIcon('calendar-days', 'Åbn Power Map', () => this.run(() => this.openPowerMap()));
		this.addCommand({ id: 'open-power-map', name: 'Åbn Power Map', callback: () => this.run(() => this.openPowerMap()) });
		const changed = (file: TAbstractFile): void => { if (this.mapStore.isMapPath(file.path)) this.mapChanges.trigger('change'); };
		this.registerEvent(this.app.vault.on('create', changed));
		this.registerEvent(this.app.vault.on('modify', changed));
		this.registerEvent(this.app.vault.on('delete', changed));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			if (this.mapStore.isMapPath(file.path) || this.mapStore.isMapPath(oldPath)) this.mapChanges.trigger('change');
		}));
		this.addSettingTab(new PowerYouSettingTab(this.app, this));
		this.addRibbonIcon('notebook-pen', 'Åbn dagens journal', () => this.run(() => this.store.open(today())));
		this.addCommand({ id: 'open-today', name: 'Åbn dagens journal', callback: () => this.run(() => this.store.open(today())) });
		// Keep the existing journal command ID for previously assigned shortcuts.
		this.addCommand({ id: 'open-journal', name: 'Åbn journalen for i dag', callback: () => this.run(() => this.store.open(today())) });
		this.addCommand({ id: 'insert-journal-panel', name: 'Indsæt datovælger', editorCallback: editor => {
			editor.replaceSelection('\n```power-you\n```\n');
		} });
		this.registerMarkdownCodeBlockProcessor('power-you', (source, el, context) => {
			context.addChild(new JournalNavigation(el, this, context.sourcePath, source));
		});
	}

	async openPowerMap(date?: string): Promise<void> {
		const source = this.app.workspace.getActiveFile();
		const selected = date ?? (source ? this.store.dateForPath(source.path) : null) ?? today();
		const leaf = this.app.workspace.getLeavesOfType(MAP_VIEW)[0] ?? this.app.workspace.getLeaf('tab');
		await leaf.setViewState({ type: MAP_VIEW, active: true, state: { date: selected } });
		await this.app.workspace.revealLeaf(leaf);
	}

	run(action: () => Promise<unknown>): void {
		void action().catch(() => {
			new Notice('Handlingen kunne ikke gennemføres. Kontrollér journalmappen, og prøv igen.');
		});
	}

	async saveSettings(settings: PowerYouSettings): Promise<void> {
		await this.saveData(settings);
		if (this.settings.rootFolder !== settings.rootFolder) this.mapStore = new PowerMapStore(this.app, settings.rootFolder);
		this.settings = settings;
		this.mapChanges.trigger('change');
	}
}
