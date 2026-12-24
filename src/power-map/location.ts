export function validateLocation(value: unknown): void {
	if (value === undefined || value === '') return;
	if (typeof value !== 'string' || value.length > 2048 || /\p{Cc}/u.test(value)) {
		throw new Error('Angiv en adresse eller et mødelink på højst 2.048 tegn.');
	}
	if (/^[a-z][a-z0-9+.-]*:/i.test(value.trim()) || value.trim().startsWith('//')) {
		try {
			const url = new URL(value);
			if (/^https:\/\//i.test(value.trim()) && url.hostname && !url.username && !url.password) return;
		} catch { /* Show the same hint for malformed and unsupported links. */ }
		throw new Error('Brug et gyldigt mødelink, der begynder med https://.');
	}
}

export function validateIssue(value: unknown): void {
	if (value === undefined) return;
	validateLocation(value);
	if (typeof value !== 'string' || !/^https:\/\/[^?#\s]+\/issues\/[1-9]\d*$/.test(value)) throw new Error('Ugyldigt link til et issue.');
}

export function locationLink(parent: HTMLElement, value?: string, issue?: string): void {
	if (issue) {
		validateIssue(issue);
		const number = issue.split('/').pop() ?? '';
		parent.createEl('a', { cls: 'py-location', text: '#' + number + ' ↗', attr: {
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
	const link = parent.createEl('a', { cls: 'py-location', attr: {
		href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': label,
	} });
	link.createSpan({ text: url && !map ? 'Åbn møde ↗' : 'Vis rute ↗' });
	link.createSpan({ text: url?.hostname ?? location, cls: 'py-location-detail' });
}
