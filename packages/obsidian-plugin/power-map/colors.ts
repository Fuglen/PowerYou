export interface MapColor { id: string; name: string; hex: string; hidden: boolean; repo?: string; twitch?: string; }
export const DEFAULT_COLORS: MapColor[] = [
	{ id: 'blue', name: 'Blå', hex: '#6d9eeb', hidden: false },
	{ id: 'green', name: 'Grøn', hex: '#6aa84f', hidden: false },
	{ id: 'yellow', name: 'Gul', hex: '#ffe599', hidden: false },
	{ id: 'orange', name: 'Orange', hex: '#f6b26b', hidden: false },
	{ id: 'red', name: 'Rød', hex: '#e06666', hidden: false },
	{ id: 'purple', name: 'Lilla', hex: '#8e7cc3', hidden: false },
	{ id: 'pink', name: 'Lyserød', hex: '#c27ba0', hidden: false },
];

export function parseColors(value: unknown): MapColor[] {
	if (!Array.isArray(value) || value.length > 32) throw new Error('Brug højst 32 farver.');
	const colors = value.map((item: unknown): MapColor => {
		if (!item || typeof item !== 'object' || !('id' in item) || !('name' in item) || !('hex' in item) || !('hidden' in item) ||
			typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(item.id) || item.id === 'none' ||
			typeof item.name !== 'string' || !item.name.trim() || item.name.trim().length > 60 ||
			typeof item.hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.hex) || typeof item.hidden !== 'boolean') {
			throw new Error('Hver farve skal have et navn og en gyldig farvekode som #6d9eeb.');
		}
		const color: MapColor = { id: item.id, name: item.name.trim(), hex: item.hex.toLowerCase(), hidden: item.hidden };
		if ('repo' in item && typeof item.repo === 'string' && item.repo) color.repo = item.repo;
		if ('twitch' in item && typeof item.twitch === 'string' && /^[1-9]\d{0,19}$/.test(item.twitch)) color.twitch = item.twitch;
		return color;
	});
	if (new Set(colors.map(color => color.id)).size !== colors.length) throw new Error('Farverne skal have forskellige id’er.');
	return colors;
}

export function textColor(hex: string): string {
	const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
		.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
	const luminance = (rgb[0] ?? 0) * 0.2126 + (rgb[1] ?? 0) * 0.7152 + (rgb[2] ?? 0) * 0.0722;
	return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff';
}

export function applyColor(element: HTMLElement, color: MapColor | undefined): void {
	if (!color) return;
	// User-selected colors are runtime values; all layout remains in styles.css.
	element.style.setProperty('--pip-map-color', color.hex);
	element.style.setProperty('--pip-map-text', textColor(color.hex));
}
