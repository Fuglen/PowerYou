import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import type PowerYouPlugin from './main';
import { validateJournalFolder } from './data/paths';
import { DEFAULT_COLORS, type MapColor, parseColors } from './power-map/colors';
import { ColorsModal } from './power-map/color-settings';

export interface PowerYouSettings { rootFolder: string; mapColors: MapColor[]; }
export const DEFAULT_SETTINGS: PowerYouSettings = { rootFolder: 'PowerYou', mapColors: DEFAULT_COLORS };

export function loadSettings(value: unknown): PowerYouSettings {
	let rootFolder = DEFAULT_SETTINGS.rootFolder;
	let mapColors = parseColors(DEFAULT_COLORS);
	if (value && typeof value === 'object') {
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
	return { rootFolder, mapColors };
}

export class PowerYouSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: PowerYouPlugin) { super(app, plugin); }

	display(): void {
		this.containerEl.empty();
		let folder = this.plugin.settings.rootFolder;
		new Setting(this.containerEl).setName('PowerYou-mappe')
			.setDesc('Journaler og månedens Power Map ligger sammen under år og måned. En anden rodmappe flytter ikke automatisk alle dine noter.')
			.addText(text => text.setValue(folder).onChange(value => { folder = value; }))
			.addButton(button => button.setButtonText('Gem').onClick(() => {
				let rootFolder: string;
				try { rootFolder = validateJournalFolder(folder); }
				catch { new Notice('Vælg en mappe i din boks uden skjulte mapper eller ugyldige tegn.'); return; }
				this.plugin.run(async () => {
					await this.plugin.saveSettings({ ...this.plugin.settings, rootFolder });
					new Notice('PowerYou-mappen er gemt.');
				});
			}));
		new Setting(this.containerEl).setName('Farver i Power Map')
			.setDesc('Vælg selv farverne, og giv dem navne efter, hvad de betyder.')
			.addButton(button => button.setButtonText('Tilpas farver').onClick(() => new ColorsModal(this.app, this.plugin).open()));
	}
}
