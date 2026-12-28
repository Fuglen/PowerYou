import { Component, Modal, Notice } from 'obsidian';
import type PowerYouPlugin from '../main';
import { addDays, isDateKey, today } from '../../core/data/dates';
import { channelUrl, feedUrl, streamTime, type Stream } from './twitch';

const day = new Intl.DateTimeFormat('da-DK', { weekday: 'short', day: 'numeric', month: 'short' });
function escapeHtml(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function shareSchedule(streams: Stream[], id: string, format: 'html' | 'discord'): string {
	const first = streams[0];
	const url = first?.channel ? channelUrl(first) : feedUrl(id);
	if (format === 'discord') {
		const rows = streams.map(s => {
			const title = s.title.replace(/[@<>]/g, c => c === '@' ? '＠' : c === '<' ? '‹' : '›').replace(/([\\`*_~|[\]])/g, '\\$1');
			return '<t:' + Math.floor(s.start / 1000) + ':F> – <t:' + Math.floor(s.end / 1000) + ':t> · ' + title;
		});
		return ['**Streamplan**', ...rows, url].join('\n');
	}
	const rows = streams.map(s => '<li><time datetime="' + new Date(s.start).toISOString() + '">' +
		escapeHtml(day.format(s.start) + ' ' + streamTime(s)) + '</time> · ' + escapeHtml(s.title) + '</li>');
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return ['<section>', '<h2>Streamplan</h2>', '<p>Tidszone ' + escapeHtml(zone) + '</p>', '<ul>', ...rows, '</ul>',
		'<a href="' + escapeHtml(url) + '">Aktuel streamplan</a>',
		'<a href="' + escapeHtml(feedUrl(id)) + '">Abonnér i kalender</a>', '</section>'].join('\n');
}

export class StreamPlanModal extends Modal {
	private owner = new Component();
	private content?: Component;
	constructor(private plugin: PowerYouPlugin) { super(plugin.app); }

	onOpen(): void {
		this.setTitle('Streamplan');
		this.owner.load();
		const root = this.contentEl;
		root.addClass('py-item-modal');
		const colors = this.plugin.settings.mapColors.filter(c => c.twitch);
		const project = root.createEl('select', { attr: { 'aria-label': 'Twitch-projekt' } });
		for (const c of colors) project.createEl('option', { text: c.name, value: c.id });
		project.hidden = colors.length < 2;
		project.value = colors[0]?.id ?? '';
		const from = root.createEl('label', { text: 'Vis syv dage fra' }).createEl('input', { type: 'date', attr: { 'aria-label': 'Startdato' } });
		from.value = today();
		const refresh = root.createEl('button', { type: 'button', text: 'Hent fra Twitch' });
		const list = root.createDiv('py-stream-plan');
		const render = () => {
			const color = colors.find(c => c.id === project.value) ?? colors[0];
			if (this.content) this.owner.removeChild(this.content);
			const owner = this.content = this.owner.addChild(new Component());
			list.empty();
			if (!color?.twitch || !isDateKey(from.value)) return;
			const id = color.twitch;
			const feed = this.plugin.twitch.read(color);
			refresh.disabled = !!feed?.pending;
			if (!feed || feed.pending) { list.setText('Henter streamplan…'); return; }
			if (feed.error) list.createEl('p', { text: feed.error, attr: { role: 'alert' } });
			const streams = Array.from({ length: 7 }, (_, i) => addDays(from.value, i)).flatMap(d => this.plugin.twitch.forDate([color], d));
			if (!streams.length) list.createEl('p', { text: 'Ingen streams i denne uge.' });
			for (const stream of streams) {
				const row = list.createDiv();
				row.createEl('strong', { text: day.format(stream.start) + ' · ' + streamTime(stream) });
				row.createDiv({ text: stream.title });
			}
			const actions = list.createDiv('py-item-actions');
			const copy = (label: string, value: string) => {
				const button = actions.createEl('button', { type: 'button', text: label });
				owner.registerDomEvent(button, 'click', () => {
					if (value.length > 2000 && label === 'Kopiér til Discord') { new Notice('For lang besked til Discord. Vælg en anden startdato.'); return; }
					const clipboard = root.ownerDocument.defaultView?.navigator.clipboard;
					if (!clipboard) { new Notice('Udklipsholderen er ikke tilgængelig.'); return; }
					void clipboard.writeText(value).then(() => new Notice('Kopieret.'), () => new Notice('Kunne ikke kopiere.'));
				});
			};
			if (streams.length && !feed.error) {
				copy('Kopiér til Discord', shareSchedule(streams, id, 'discord'));
				copy('Kopiér HTML', shareSchedule(streams, id, 'html'));
			}
			copy('Kopiér kalenderlink', feedUrl(id));
			list.createEl('p', { cls: 'py-item-hint', text: 'Kun offentlige Twitch-udsendelser. Tekst og HTML viser den valgte uge. Kalenderlinket følger ændringer på Twitch. Intet sendes automatisk.' });
		};
		this.owner.registerDomEvent(from, 'change', render);
		this.owner.registerDomEvent(project, 'change', render);
		this.owner.registerEvent(this.plugin.mapChanges.on('streams', render));
		this.owner.registerDomEvent(refresh, 'click', () => {
			void this.plugin.twitch.refresh(colors.filter(c => c.id === project.value), true);
			render();
		});
		void this.plugin.twitch.refresh(colors);
		render();
	}

	onClose(): void { this.owner.unload(); this.contentEl.empty(); }
}
