import { validateIssue, validateLocation } from '../../core/power-map/location';
export { validateLocation };

export function locationLink(parent: HTMLElement, value?: string, issue?: string): void {
	if (issue) {
		validateIssue(issue);
		const number = issue.split('/').pop() ?? '';
		parent.createEl('a', { cls: 'pip-location', text: '#' + number + ' ↗', attr: {
			href: issue, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Åbn issue #' + number + ' i Forgejo',
		} });
	}
	const location = value?.trim();
	if (!location) return;
	validateLocation(location);
	const url = /^https:\/\//i.test(location) ? new URL(location) : null;
	const map = url && (url.hostname === 'maps.app.goo.gl' || url.hostname === 'maps.google.com' ||
		(url.hostname === 'www.google.com' && url.pathname.startsWith('/maps')));
	const href = url ? url.href : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location)}&dir_action=navigate`;
	const label = url ? map ? 'Åbn i Google Maps' : `Åbn mødelink på ${url.hostname}` : `Vis rute til ${location} i Google Maps`;
	const link = parent.createEl('a', { cls: 'pip-location', attr: {
		href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': label,
	} });
	link.createSpan({ text: url && !map ? 'Åbn møde ↗' : 'Vis rute ↗' });
	link.createSpan({ text: url?.hostname ?? location, cls: 'pip-location-detail' });
}
