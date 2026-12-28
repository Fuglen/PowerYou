import { Component, Modal, Notice, requireApiVersion } from 'obsidian';
import type PowerYouPlugin from '../main';
import { parseColors, type MapColor } from '../power-map/colors';
import { newId } from '../power-map/planning';
import { issueToken, repository, saveIssueToken } from './forgejo';
import { twitchId } from './twitch';

type Editor = 'project' | 'forgejo' | 'twitch';

export class ProjectEditor extends Modal {
	private owner = new Component();

	constructor(private plugin: PowerYouPlugin, private project: MapColor | undefined, private mode: Editor,
		private saved: (id: string) => void) { super(plugin.app); }

	onOpen(): void {
		this.owner.load();
		const root = this.contentEl;
		root.addClass('py-item-modal');
		const original = this.project;
		const projects = this.plugin.settings.mapColors;
		const mode = this.mode;
		const provider = mode === 'forgejo' ? 'Forgejo' : 'Twitch';
		this.setTitle(mode === 'project' ? (original ? 'Redigér projekt' : 'Nyt projekt') : provider + ' · ' + original?.name);
		const input = (label: string, value: string, type = 'text', placeholder = '') => {
			const field = root.createEl('label', { text: label }).createEl('input', { type, attr: {
				'aria-label': label, placeholder, autocomplete: 'off',
			} });
			field.value = value;
			return field;
		};
		const read = mode === 'project' ? this.projectFields(input) : mode === 'forgejo' ? this.forgejoFields(input) : this.twitchFields(input);
		const actions = root.createDiv('py-item-actions');
		const save = actions.createEl('button', { type: 'button', text: mode === 'project' ? 'Gem projekt' : 'Gem integration', cls: 'mod-cta' });
		const submit = async (remove: boolean) => {
			if (save.disabled) return;
			save.disabled = true;
			try {
				if (projects !== this.plugin.settings.mapColors || (original && !projects.includes(original))) {
					throw new Error('Projektet er ændret et andet sted. Åbn projekterne igen.');
				}
				const next: MapColor = original ? { ...original } : { id: 'color-' + newId(), name: '', hex: '', hidden: false };
				const token = read(next, remove);
				const mapColors = parseColors(original ? projects.map(c => c === original ? next : c) : [...projects, next]);
				await this.plugin.saveSettings({ ...this.plugin.settings, mapColors });
				if (token !== undefined) saveIssueToken(this.app, next, token);
				this.close();
				this.saved(next.id);
			} catch (error) { new Notice(error instanceof Error ? error.message : 'Kunne ikke gemme projektet.'); }
			finally { save.disabled = false; }
		};
		this.owner.registerDomEvent(save, 'click', () => { void submit(false); });
		const cancel = actions.createEl('button', { type: 'button', text: 'Annuller' });
		this.owner.registerDomEvent(cancel, 'click', () => this.close());
		if (mode === 'forgejo' ? original?.repo : mode === 'twitch' && original?.twitch) {
			const remove = actions.createEl('button', { type: 'button', text: 'Fjern integration', cls: 'py-item-delete' });
			let confirm = false;
			this.owner.registerDomEvent(remove, 'click', () => {
				if (confirm) { void submit(true); return; }
				confirm = true;
				remove.setText('Fjern ' + provider + ' fra projektet');
			});
		}
	}

	private projectFields(input: Input) {
		const name = input('Projektnavn', this.project?.name ?? '', 'text', 'Fx arbejde eller TFB');
		name.maxLength = 60;
		const hex = input('Farve', this.project?.hex ?? '#6d9eeb', 'color');
		const hidden = input('Skjul i nye farvevalg', '', 'checkbox');
		hidden.checked = !!this.project?.hidden;
		hidden.parentElement?.addClass('py-work-option');
		name.focus();
		return (next: MapColor) => {
			if (!name.value.trim()) throw new Error('Giv projektet et navn.');
			next.name = name.value.trim();
			next.hex = hex.value;
			next.hidden = hidden.checked;
			return undefined;
		};
	}

	private forgejoFields(input: Input) {
		const repo = input('Forgejo-projekt', this.project?.repo ?? '', 'text', 'https://git.eksempel.dk/tfb/spil');
		const token = input('Adgangstoken til privat projekt', '', 'password', 'Valgfrit');
		token.disabled = !requireApiVersion('1.11.4');
		let forget = false;
		if (this.project?.repo && issueToken(this.app, this.project)) {
			token.placeholder = 'Behold nuværende token';
			const clear = this.contentEl.createEl('button', { type: 'button', text: 'Fjern gemt token ved næste gemning' });
			this.owner.registerDomEvent(clear, 'click', () => { forget = true; clear.hidden = true; token.placeholder = 'Valgfrit'; });
		}
		this.contentEl.createDiv({ cls: 'py-item-hint', text: 'Ved valg af issue sendes søgningen og eventuelt token til din Forgejo-server. Brug kun læseadgang til issues. Linket gemmes i boksen.' });
		return (next: MapColor, remove: boolean) => {
			if (remove) { delete next.repo; return ''; }
			next.repo = repository(repo.value.trim());
			const value = token.value.trim();
			if (/\s/.test(value)) throw new Error('Angiv et gyldigt token.');
			return value || forget || next.repo !== this.project?.repo ? value : undefined;
		};
	}

	private twitchFields(input: Input) {
		const channel = input('Offentlig Twitch-kalender', this.project?.twitch ?? '', 'text', 'Abonnementslink eller numerisk kanal-id');
		this.contentEl.createDiv({ cls: 'py-item-hint', text: 'PowerYou henter din offentlige streamplan fra Twitch, når du åbner Power Map eller en journal. Kun kanalens ID sendes.' });
		return (next: MapColor, remove: boolean) => {
			if (remove) delete next.twitch;
			else {
				next.twitch = twitchId(channel.value);
				if (this.plugin.settings.mapColors.some(c => c.id !== next.id && c.twitch === next.twitch)) {
					throw new Error('Twitch-kanalen har allerede et projekt.');
				}
			}
			return undefined;
		};
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

type Input = (label: string, value: string, type?: string, placeholder?: string) => HTMLInputElement;
