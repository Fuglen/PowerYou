import type PowerYouPlugin from '../main';
import { applyColor } from '../power-map/colors';
import { workLabels } from './graph';
import { channelUrl, streamTime, type Stream } from './twitch';

export function loadProjects(plugin: PowerYouPlugin, month?: string): void {
	if (month) void plugin.work?.refresh(month);
	if (plugin.settings.mapColors.some(c => c.twitch)) void plugin.twitch?.refresh(plugin.settings.mapColors);
}

export function projectBadges(button: HTMLElement, plugin: PowerYouPlugin, date: string, year: boolean): void {
	const colors = plugin.settings.mapColors;
	const status = plugin.work?.status(date);
	const streams = plugin.twitch?.forDate(colors, date) ?? [];
	if ((!status || status === 'none') && !streams.length) return;
	const labels: string[] = [];
	const badges = button.createDiv('py-project-badges');
	const badge = (text: string, color: string | undefined, symbol: string) => {
		const el = badges.createSpan({ attr: { title: text } });
		applyColor(el, colors.find(c => c.id === color));
		if (!year) {
			el.createSpan({ text: symbol, cls: 'py-badge-symbol' });
			el.createSpan({ text, cls: 'py-badge-text' });
		}
		labels.push(text);
	};
	if (status && status !== 'none') badge(workLabels[status], plugin.work.color, workLabels[status].slice(0, 2));
	for (const stream of streams) badge('▶ ' + streamTime(stream) + ' ' + stream.title, stream.color, '▶');
	const label = [button.getAttribute('aria-label'), ...labels].join(', ');
	button.setAttribute('aria-label', label);
	button.setAttribute('title', label);
}

export function streamRow(parent: HTMLElement, plugin: PowerYouPlugin, stream: Stream): void {
	const row = parent.createDiv('py-stream-row');
	applyColor(row, plugin.settings.mapColors.find(c => c.id === stream.color));
	row.createEl('strong', { text: '▶ ' + streamTime(stream) });
	if (stream.channel) row.createEl('a', { text: stream.title + ' ↗', attr: { href: channelUrl(stream), target: '_blank', rel: 'noopener noreferrer' } });
	else row.createSpan({ text: stream.title });
}
