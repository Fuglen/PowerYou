import { ProjectsModal } from './projects/settings';
import { defaultColumns, parseColumns, type Column } from '../core/tracking/model';
import { trackingSettings } from './tracking/settings';
import { App, Notice, PluginSettingTab, Setting, type Vault } from 'obsidian';
import type PipPlugin from './main';
import { validateJournalFolder } from './data/paths';
import { DEFAULT_COLORS, type MapColor, parseColors } from './power-map/colors';

export interface PipSettings { rootFolder: string; mapColors: MapColor[]; dailyQuote: boolean; columns: Column[]; trackMap: boolean; }
export const DEFAULT_SETTINGS: PipSettings = { rootFolder: 'pip', mapColors: DEFAULT_COLORS, dailyQuote: false, columns: defaultColumns, trackMap: false };

export function loadSettings(value: unknown, vault?: Pick<Vault, 'getFolderByPath'>): PipSettings {
	// Older installs may have created journals without ever saving settings.
	let rootFolder = vault?.getFolderByPath('PowerYou') && !vault.getFolderByPath(DEFAULT_SETTINGS.rootFolder)
		? 'PowerYou' : DEFAULT_SETTINGS.rootFolder;
	let dailyQuote = DEFAULT_SETTINGS.dailyQuote;
	let columns = parseColumns(defaultColumns);
	let trackMap = false;
	let mapColors = parseColors(DEFAULT_COLORS);
	if (value && typeof value === 'object') {
		trackMap = 'trackMap' in value && value.trackMap === true;
		if ('columns' in value) {
			try { columns = parseColumns(value.columns); } catch { /* Keep the default layout. */ }
		}
		dailyQuote = 'dailyQuote' in value && value.dailyQuote === true;
		try {
			if ('rootFolder' in value && typeof value.rootFolder === 'string') rootFolder = validateJournalFolder(value.rootFolder);
			else if ('journalFolder' in value && typeof value.journalFolder === 'string') {
				const old = validateJournalFolder(value.journalFolder);
				rootFolder = old.endsWith('/Journal') ? old.slice(0, -'/Journal'.length) : old;
			}
		} catch { /* Brug standardmappen, hvis den gemte sti er ugyldig. */ }
		if ('mapColors' in value) {
			try { mapColors = parseColors(value.mapColors); } catch { /* Bevar et gyldigt farvevalg ved beskadigede indstillinger. */ }
		}
	}
	return { rootFolder, mapColors, dailyQuote, columns, trackMap };
}

export class PipSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: PipPlugin) { super(app, plugin); }

	display(): void {
		this.containerEl.empty();
		let folder = this.plugin.settings.rootFolder;
		new Setting(this.containerEl).setName('Rodmappe til pip')
			.setDesc('Huskelisten ligger i rodmappen. PowerJournal og PowerMap ligger under år og måned. En anden rodmappe flytter ikke automatisk dine noter.')
			.addText(text => text.setValue(folder).onChange(value => { folder = value; }))
			.addButton(button => button.setButtonText('Gem').onClick(() => {
				let rootFolder: string;
				try { rootFolder = validateJournalFolder(folder); }
				catch { new Notice('Vælg en mappe i din boks uden skjulte mapper eller ugyldige tegn.'); return; }
				this.plugin.run(async () => {
					await this.plugin.saveSettings({ ...this.plugin.settings, rootFolder });
					new Notice('Rodmappen er gemt.');
				});
			}));
		new Setting(this.containerEl).setName('Dagens citat')
			.setDesc('Hent et engelsk citat fra ZenQuotes i dagens journal. Tjenesten ser din IP-adresse. Ingen noter, filnavne eller datoer sendes.')
			.addToggle(toggle => toggle.setValue(this.plugin.settings.dailyQuote).onChange(dailyQuote => {
				this.plugin.run(() => this.plugin.saveSettings({ ...this.plugin.settings, dailyQuote }));
			}));
		new Setting(this.containerEl).setName('Lokation og mødelinks')
			.setDesc('Adresser og links gemmes i dine noter. Når du åbner et link, deles destinationen med Google Maps eller mødetjenesten.');
		new Setting(this.containerEl).setName('Projekter i PowerMap')
			.setDesc('Vælg navn, farve og rækkefølge. Tilføj integrationer til de projekter, der har brug for dem.')
			.addButton(button => button.setButtonText('Tilpas projekter').onClick(() => new ProjectsModal(this.plugin).open()));
		trackingSettings(this.containerEl, this.plugin);
	}
}
