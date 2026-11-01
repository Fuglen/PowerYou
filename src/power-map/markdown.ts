import { getFrontMatterInfo, parseYaml, stringifyYaml } from 'obsidian';
import { isRecord, type MapMonth, parseMonth } from './model';

function frontmatter(content: string) {
	const info = getFrontMatterInfo(content);
	if (!info.exists && /^\uFEFF?---[ \t]*\r?\n/.test(content)) throw new Error('Kalendernotens egenskaber er ikke afsluttet korrekt.');
	let values: unknown = {};
	if (info.exists) {
		try { values = parseYaml(info.frontmatter); }
		catch { throw new Error('Kalendernotens egenskaber kunne ikke læses. Ret YAML-fejlen, før du gemmer.'); }
		const blank = info.frontmatter.split('\n').every(line => !line.trim() || line.trimStart().startsWith('#'));
		if (blank && values == null) values = {};
	}
	if (!isRecord(values)) throw new Error('Kalendernotens egenskaber skal være et objekt.');
	return { values, prefixLength: info.exists ? info.contentStart : content.startsWith('\uFEFF') ? 1 : 0 };
}

export function readMonth(content: string, month: string): MapMonth {
	return parseMonth(frontmatter(content).values['power-map'], month);
}

export function changeMonth(content: string, month: string, change: (data: MapMonth) => void) {
	const current = frontmatter(content);
	const data = parseMonth(current.values['power-map'], month);
	change(data);
	current.values['power-map'] = parseMonth(data, month);
	const newline = content.includes('\r\n') ? '\r\n' : '\n';
	const yaml = stringifyYaml(current.values).trimEnd().replace(/\r?\n/g, newline);
	const prefix = `${content.startsWith('\uFEFF') ? '\uFEFF' : ''}---${newline}${yaml}${newline}---${newline}`;
	return { prefix, prefixLength: current.prefixLength, content: prefix + content.slice(current.prefixLength) };
}
