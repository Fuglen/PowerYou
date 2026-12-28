import { TwitchFeeds } from './projects/twitch';
import { WorkCalendar } from './projects/work';
import { registerTracking, sleepSync } from './tracking/register';
import type { SleepSync } from './tracking/sleep';
import { Plugin, Notice, Events, type TAbstractFile } from 'obsidian';
import { loadSettings, type PipSettings, PipSettingTab } from './settings';
import { registerNoteOpening } from './data/open-notes';
import { TASK_VIEW, TaskView } from './tasks/view';
import { ItemModal } from './tasks/item-modal';
import { JournalStore } from './data/store';
import { isDateKey, today } from '../core/data/dates';
import { dayLanguages } from '../core/data/reflections';
import { PowerMapStore } from './power-map/store';
import { MAP_VIEW, PowerMapView } from './power-map/view';
import { mapProtocols, powerMapLink } from './data/template';
import { DailyQuote } from './journal/daily-quote';
import { ReflectionSession } from './journal/reflection-panel';
import { DayOverview } from './journal/day-overview';

export default class PipPlugin extends Plugin {
	settings!: PipSettings;
	store!: JournalStore;
	mapStore!: PowerMapStore;
	tracking!: SleepSync;
	twitch!: TwitchFeeds;
	work!: WorkCalendar;
	mapChanges = new Events();
	quotes = new DailyQuote();
	reflectionSession = new ReflectionSession();

	async onload(): Promise<void> {
		this.settings = loadSettings(await this.loadData(), this.app.vault);
		this.store = new JournalStore(this.app, () => this.settings);
		this.mapStore = new PowerMapStore(this.app, this.settings.rootFolder);
		this.twitch = new TwitchFeeds(() => {
			this.mapChanges.trigger('streams');
			this.mapChanges.trigger('change');
		});
		this.work = new WorkCalendar(this.app, () => {
			this.mapChanges.trigger('work');
			this.mapChanges.trigger('change');
		});
		this.register(() => this.work.reset());
		this.tracking = registerTracking(this);
		for (const language of dayLanguages) {
			this.registerMarkdownCodeBlockProcessor(language, (source, el, context) => {
				const date = source.split('\n', 1)[0]?.trim() || this.store.dateForPath(context.sourcePath) || '';
				context.addChild(new DayOverview(el, this, date, context.sourcePath, source));
			});
		}
		this.registerView(MAP_VIEW, leaf => new PowerMapView(leaf, this));
		this.registerView(TASK_VIEW, leaf => new TaskView(leaf, this));
		const openTasks = () => this.run(() => this.openTasks());
		this.addCommand({ id: 'open-tasks', name: 'Åbn huskelisten', callback: openTasks });
		this.addCommand({ id: 'add-undated-task', name: 'Tilføj opgave uden dato',
			callback: () => new ItemModal(this, '', { kind: 'task' }).open() });
		this.addRibbonIcon('list-checks', 'Åbn huskelisten', openTasks);
		registerNoteOpening(this);
		this.addRibbonIcon('calendar-days', 'Åbn PowerMap', () => this.run(() => this.openPowerMap()));
		this.addCommand({ id: 'open-power-map', name: 'Åbn PowerMap', callback: () => this.run(() => this.openPowerMap()) });
		const changed = (file: TAbstractFile): void => { if (this.mapStore.isMapPath(file.path)) this.mapChanges.trigger('change'); };
		this.registerEvent(this.app.vault.on('create', changed));
		this.registerEvent(this.app.vault.on('modify', changed));
		this.registerEvent(this.app.vault.on('delete', changed));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			if (this.mapStore.isMapPath(file.path) || this.mapStore.isMapPath(oldPath)) this.mapChanges.trigger('change');
		}));
		this.addSettingTab(new PipSettingTab(this.app, this));
		this.addRibbonIcon('notebook-pen', 'Åbn PowerJournal for i dag', () => this.run(() => this.store.open(today())));
		this.addCommand({ id: 'open-today', name: 'Åbn PowerJournal for i dag', callback: () => this.run(() => this.store.open(today())) });
		// Keep the existing journal command ID for previously assigned shortcuts.
		this.addCommand({ id: 'open-journal', name: 'Åbn journalen for i dag', callback: () => this.run(() => this.store.open(today())) });
		// Keep the existing command ID for previously assigned shortcuts.
		this.addCommand({ id: 'insert-journal-panel', name: 'Indsæt link til PowerMap', editorCallback: (editor, view) => {
			const date = this.store.dateForPath(view.file?.path ?? '') ?? today();
			editor.replaceSelection(`\n${powerMapLink(date)}\n`);
		} });
		for (const protocol of mapProtocols) {
			this.registerObsidianProtocolHandler(protocol, params => {
				if (!isDateKey(params.date ?? '')) { new Notice('PowerMap-linket indeholder ikke en gyldig dato.'); return; }
				this.run(() => this.openPowerMap(params.date));
			});
		}
	}

	openPowerMap(date?: string): Promise<void> { return this.openOverview(MAP_VIEW, date); }
	openTasks(date?: string): Promise<void> { return this.openOverview(TASK_VIEW, date); }

	private async openOverview(type: string, date?: string): Promise<void> {
		const source = this.app.workspace.getActiveFile();
		const selected = date ?? (source ? this.store.dateForPath(source.path) : null);
		const state = type === TASK_VIEW && !selected ? { date: today(), scope: 'all' } : { date: selected ?? today() };
		const leaf = this.app.workspace.getLeavesOfType(type)[0] ?? this.app.workspace.getLeaf('tab');
		await leaf.setViewState({ type, active: true, state });
		await this.app.workspace.revealLeaf(leaf);
	}

	run(action: () => Promise<unknown>): void {
		void action().catch(() => {
			new Notice('Handlingen kunne ikke gennemføres. Kontrollér journalmappen, og prøv igen.');
		});
	}

	async saveSettings(settings: PipSettings): Promise<void> {
		await this.saveData(settings);
		const rootChanged = this.settings.rootFolder !== settings.rootFolder;
		const layoutChanged = this.settings.columns !== settings.columns;
		if (rootChanged) {
			this.tracking.reset();
			this.mapStore = new PowerMapStore(this.app, settings.rootFolder);
			this.tracking = sleepSync(this);
		}
		const quoteChanged = this.settings.dailyQuote !== settings.dailyQuote;
		this.settings = settings;
		if (layoutChanged || rootChanged) this.mapChanges.trigger('tracking-settings');
		if (quoteChanged) this.mapChanges.trigger('quote-change');
		this.mapChanges.trigger('change');
	}
}
