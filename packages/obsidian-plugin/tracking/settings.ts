import { Component, Modal, Notice, requireApiVersion, Setting } from 'obsidian';
import type PowerYouPlugin from '../main';
import { newId } from '../power-map/planning';
import { parseColumns, types, type Kind } from '../../core/tracking/model';
import { SleepError, sleepEnabled, connection, fetchSleep, parseConnection, setConnection, type Connection } from './sleep';
import { today } from '../../core/data/dates';

export function trackingSettings(parent: HTMLElement, plugin: PowerYouPlugin): void {
	new Setting(parent).setName('Power Tracking').setHeading();
	new Setting(parent).setName('Felter og rækkefølge')
		.setDesc('Omdøb eller skjul felter, og tilføj dine egne. Skjulte værdier bevares.')
		.addButton(button => button.setButtonText('Tilpas felter').onClick(() => new ColumnsModal(plugin).open()));
	new Setting(parent).setName('Registrér besøg i Power Map')
		.setDesc('Gem automatisk ja på dagens dato, når du åbner Power Map. Manuelle svar bevares.')
		.addToggle(toggle => toggle.setValue(plugin.settings.trackMap).onChange(trackMap => {
			plugin.run(() => plugin.saveSettings({ ...plugin.settings, trackMap }));
		}));
	new Setting(parent).setName('Søvn fra Home Assistant')
		.setDesc('Valgfrit på denne enhed. Hent nattens tider, når du åbner dagens journal eller Power Tracking. Tiderne gemmes i boksen.')
		.addButton(button => button.setButtonText('Forbindelse').onClick(() => new SleepModal(plugin).open()));
}

export class ColumnsModal extends Modal {
	private owner = new Component();
	private fields = this.plugin.settings.columns.map(c => ({ ...c }));

	constructor(private plugin: PowerYouPlugin) { super(plugin.app); }

	onOpen(): void {
		this.setTitle('Tilpas felter');
		this.contentEl.addClass('py-track-settings');
		this.render();
	}

	private render(): void {
		this.owner.unload();
		this.owner = new Component();
		this.owner.load();
		const root = this.contentEl;
		root.empty();
		root.createEl('p', { text: 'Markér de felter, du vil se. Brug pilene til at ændre rækkefølgen. Skjulte felter beholder deres data.' });
		this.fields.forEach((column, i) => {
			const row = root.createDiv('py-track-config');
			const visible = row.createEl('input', { type: 'checkbox', attr: { 'aria-label': 'Vis ' + column.label } });
			visible.checked = !column.hidden;
			this.owner.registerDomEvent(visible, 'change', () => { column.hidden = !visible.checked; });
			const name = row.createEl('input', { type: 'text', attr: { maxlength: 60, 'aria-label': 'Feltnavn ' + (i + 1), title: types[column.kind] } });
			name.value = column.label;
			this.owner.registerDomEvent(name, 'input', () => { column.label = name.value; });
			for (const delta of [-1, 1]) {
				const move = row.createEl('button', { type: 'button', text: delta < 0 ? '↑' : '↓',
					attr: { 'aria-label': 'Flyt ' + column.label + (delta < 0 ? ' op' : ' ned') } });
				move.disabled = !this.fields[i + delta];
				this.owner.registerDomEvent(move, 'click', () => {
					this.fields.splice(i, 1);
					this.fields.splice(i + delta, 0, column);
					this.render();
					root.querySelector<HTMLElement>(`[aria-label="Feltnavn ${i + delta + 1}"]`)?.focus();
				});
			}
		});
		const tools = root.createDiv('py-track-tools');
		const kind = tools.createEl('select', { attr: { 'aria-label': 'Ny felttype' } });
		for (const [value, text] of Object.entries(types)) if (value !== 'sleep') kind.createEl('option', { text, value });
		const add = tools.createEl('button', { text: 'Tilføj felt', type: 'button' });
		add.disabled = this.fields.length >= 50;
		this.owner.registerDomEvent(add, 'click', () => {
			this.fields.push({ id: 'custom-' + newId(), kind: kind.value as Kind, label: '' });
			this.render();
			root.querySelector<HTMLElement>(`[aria-label="Feltnavn ${this.fields.length}"]`)?.focus();
		});
		const save = tools.createEl('button', { type: 'button', cls: 'mod-cta', text: 'Gem' });
		this.owner.registerDomEvent(save, 'click', () => this.plugin.run(async () => {
			let columns;
			try { columns = parseColumns(this.fields); }
			catch (error) { new Notice(error instanceof Error ? error.message : 'Kontrollér felterne.'); return; }
			await this.plugin.saveSettings({ ...this.plugin.settings, columns });
			this.close();
		}));
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}

class SleepModal extends Modal {
	private owner = new Component();
	constructor(private plugin: PowerYouPlugin) { super(plugin.app); }

	onOpen(): void {
		this.setTitle('Søvn fra Home Assistant');
		this.owner.load();
		const root = this.contentEl;
		root.addClass('py-item-modal');
		if (!requireApiVersion('1.11.4')) {
			root.createEl('p', { text: 'Opdatér til Obsidian 1.11.4 eller nyere for at gemme dit adgangstoken sikkert.' });
			return;
		}
		root.createEl('p', { text: 'Aktivér søvn i Health Connect og søvnsensorerne i Home Assistant-appen. Brug sensorernes ID’er fra din egen server.' });
		root.createEl('p', { cls: 'py-item-hint', text: 'Serveren modtager dit token og sensorernes ID’er. Brug en separat bruger uden administratorrettigheder. Tokenet kan give adgang til mere end søvn og gemmes som en hemmelighed i Obsidian. Ingen noter sendes.' });
		let existing: Connection | undefined;
		try { existing = connection(this.app); } catch { /* Allow replacement of an unreadable configuration. */ }
		const input = (label: string, value: string, placeholder: string, password = false) => {
			const field = root.createEl('label', { text: label }).createEl('input', { type: password ? 'password' : 'text',
				attr: { placeholder, autocomplete: 'off', 'aria-label': label } });
			field.value = value;
			return field;
		};
		const url = input('Serveradresse', existing?.url ?? '', 'https://ha.example.org');
		const token = input('Langtidstoken', '', existing ? 'Behold nuværende token' : 'Indsæt token', true);
		const start = input('Søvnstart', existing?.start ?? '', 'sensor.telefon_health_connect_sleep_start');
		const end = input('Søvnslut', existing?.end ?? '', 'sensor.telefon_health_connect_sleep_end');
		const duration = input('Søvnvarighed med faser (valgfri)', existing?.duration ?? '', 'sensor.telefon_health_connect_sleep_duration');
		this.owner.registerDomEvent(start, 'change', () => {
			if (!end.value && start.value.endsWith('_start')) end.value = start.value.replace(/_start$/, '_end');
		});
		const status = root.createEl('p', { cls: 'py-item-hint', attr: { role: 'status' } });
		const actions = root.createDiv('py-item-actions');
		const off = actions.createEl('button', { type: 'button', text: 'Afbryd' });
		off.hidden = !sleepEnabled(this.app);
		const apply = (config?: Connection) => {
			setConnection(this.app, config);
			this.plugin.tracking.reset();
			this.plugin.mapChanges.trigger('tracking-settings');
			this.close();
		};
		this.owner.registerDomEvent(off, 'click', () => {
			try { apply(); }
			catch { status.setText('Kontrollér enhedens lager, og tilbagekald tokenet i Home Assistant.'); }
		});
		const save = actions.createEl('button', { type: 'button', cls: 'mod-cta', text: 'Test og aktivér' });
		let closed = false;
		this.owner.register(() => { closed = true; });
		const connect = async () => {
			save.disabled = off.disabled = true;
			status.setText('Tester forbindelsen…');
			try {
				const config = parseConnection({ url: url.value.trim(), token: token.value.trim() || (url.value.trim() === existing?.url && existing.token),
					start: start.value.trim(), end: end.value.trim(), duration: duration.value.trim() });
				const sleep = await fetchSleep(config, today());
				if (closed) return;
				apply(config);
				new Notice(sleep ? 'Forbundet. Åbn dagens tracking for at hente søvn.' : 'Forbundet. Ingen nattesøvn for i dag endnu.');
			} catch (error) {
				status.setText(error instanceof SleepError
					? error.message : 'Kontrollér HTTPS-adresse, token og sensorer.');
			} finally { save.disabled = off.disabled = false; }
		};
		this.owner.registerDomEvent(save, 'click', () => { void connect(); });
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}
