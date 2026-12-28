export const sections = ['gratitude', 'wins', 'improvements'] as const;
export type Section = typeof sections[number];
export type Reflections = Record<Section, string[]>;

export const headings = {
	gratitude: 'I dag er jeg taknemmelig for',
	wins: 'Sejre',
	improvements: 'Forbedringer',
};

export function overviewSource(date: string, entries?: Reflections): string {
	const lines = [date];
	for (const section of sections) {
		const items = entries?.[section];
		if (!items?.length) continue;
		lines.push('', '## ' + headings[section], ...items.map(text => '- ' + text));
	}
	return lines.join('\n');
}

// Only edit the format we write. Never silently discard unrecognised lines in a note.
export function readReflections(source: string, date: string): Reflections | null {
	const entries: Reflections = { gratitude: [], wins: [], improvements: [] };
	const text = source.replace(/\r\n/g, '\n').trim() || date;
	let section: Section | undefined;
	for (const line of text.split('\n').slice(1)) {
		if (line.startsWith('## ')) section = sections.find(key => line === '## ' + headings[key]);
		if (section && line.startsWith('- ')) entries[section].push(line.slice(2));
	}
	if (sections.some(key => entries[key].length > 3 || entries[key].some(item => !item.trim()))) return null;
	return overviewSource(date, entries) === text ? entries : null;
}

export function replaceReflections(content: string, date: string, original: Reflections, next: Reflections): string {
	const blocks = Array.from(content.matchAll(/^```power-you-day[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm));
	const block = blocks[0];
	if (blocks.length !== 1 || !block || block[1] === undefined ||
		(block[1].replace(/\r\n/g, '\n').trim() || date) !== overviewSource(date, original)) {
		throw new Error('Journalen er ændret. Åbn den igen gennem PowerYou, før du gemmer.');
	}
	if (sections.some(key => next[key].length > 3 || next[key].some(text => !text.trim() || /[\r\n]/.test(text)))) {
		throw new Error('Skriv én refleksion på hver linje.');
	}
	const newline = block[0].includes('\r\n') ? '\r\n' : '\n';
	const start = block.index + block[0].indexOf('\n') + 1;
	return content.slice(0, start) + overviewSource(date, next).replace(/\n/g, newline) + newline + content.slice(start + block[1].length);
}

export const dayOverviewBlock = (date: string, entries?: Reflections): string => `\`\`\`power-you-day\n${overviewSource(date, entries)}\n\`\`\``;

export function journalTemplate(date: string): string {
	return dayOverviewBlock(date) + '\n\n';
}
